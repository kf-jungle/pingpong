import { sequence, type ChatMessage } from "../chat/messageApi";
import { memberPathId } from "../moderation/memberApi";
import { z } from "zod";
import { createApi } from "../../shared/api/client";
import { sessionFetch } from "../../shared/api/session";
import { noteLoginRequired } from "../account/account";

import { mentionBits, maskSpoilers } from "../chat/messageText";
const id = memberPathId;
const mode = z.enum(["ALL", "MENTIONS", "MUTE"]);
export const settingsSchema = z
  .object({
    user_id: id,
    mode,
    mentions: z.boolean(),
    allow_mentions_when_muted: z.boolean(),
    targets: z.array(
      z.object({
        server_id: id,
        mention_mask: z.number().int().min(0).max(7).nullish(),
        allow_everyone: z.boolean().nullish(),
        server_name: z.string().min(1),
        channel_id: id.nullish(),
        channel_name: z.string().min(1).nullish(),
        latest_seq: sequence.optional(),
        can_write: z.boolean().nullish(),
        mode: mode.nullish(),
      }),
    ),
    // 먼저 배포된 웹이 이전 서버의 응답을 받을 수 있다.
    muted_dms: z.array(id).default([]),
    dms: z
      .array(
        z.object({
          channel_id: id,
          latest_seq: sequence,
          can_write: z.boolean(),
        }),
      )
      .optional(),
  })
  .transform((v) => ({
    userId: v.user_id,
    mode: v.mode,
    mentions: v.mentions,
    allowMuted: v.allow_mentions_when_muted,
    targets: v.targets.map((t) => ({
      serverId: t.server_id,
      serverName: t.server_name,
      ...(t.mention_mask != null ? { mentionMask: t.mention_mask } : {}),
      ...(t.allow_everyone != null ? { allowEveryone: t.allow_everyone } : {}),
      channelId: t.channel_id,
      channelName: t.channel_name,
      latestSeq: t.latest_seq,
      canWrite: t.can_write,
      mode: t.mode,
    })),
    mutedDms: v.muted_dms,
    dms: v.dms?.map((d) => ({
      channelId: d.channel_id,
      latestSeq: d.latest_seq,
      canWrite: d.can_write,
    })),
  }));
export type Preferences = z.infer<typeof settingsSchema>;
export type Target = Preferences["targets"][number];
export type Change = {
  mode?: string;
  mentions?: boolean;
  mentionMask?: number;
  allowEveryone?: boolean;
  allowMentionsWhenMuted?: boolean;
  serverId?: string;
  channelId?: string;
};
const api = createApi(sessionFetch);
export async function preferences(change?: Change, signal?: AbortSignal) {
  try {
    return await api(change ? "R020" : "R019", settingsSchema, {
      signal,
      body: change && {
        mode: change.mode,
        mention_mask: change.mentionMask,
        allow_everyone: change.allowEveryone,
        mentions: change.mentions,
        allow_mentions_when_muted: change.allowMentionsWhenMuted,
        server_id: change.serverId,
        channel_id: change.channelId,
      },
    });
  } catch (error) {
    noteLoginRequired(error);
    throw error;
  }
}

export function inherited(p: Preferences, t: Target) {
  return (
    (t.channelId &&
      p.targets.find((s) => !s.channelId && s.serverId === t.serverId)?.mode) ||
    p.mode
  );
}
const author = z.object({ user_id: id, nickname: z.string().optional() });
const message = z.object({
  message_id: id,
  channel_id: id,
  author,
  text: z.string(),
  message_type: z.string().optional(),
  role_mention: z.boolean().optional(),
});
const event = z.discriminatedUnion("type", [
  z.object({ type: z.literal("message.created"), data: z.object({ message }) }),
  z.object({
    type: z.literal("mention.created"),
    data: z.object({
      message_id: id,
      channel_id: id,
      from_user: author,
      text: z.string().optional(),
    }),
  }),
]);
export function noticeChannel(raw: unknown) {
  const data = event.safeParse(raw).data?.data;
  if (data)
    return "message" in data ? data.message.channel_id : data.channel_id;
}
export function allows(p: Preferences, target: Target, mention: boolean) {
  const mode = target.mode ?? inherited(p, target);
  return mention
    ? p.mentions && (mode !== "MUTE" || p.allowMuted)
    : mode === "ALL";
}
export function notice(raw: unknown, p: Preferences) {
  const parsed = event.safeParse(raw);
  if (!parsed.success) return;
  const data = parsed.data.data;
  if ("message" in data) {
    const m = data.message;
    // 환영 글은 대화가 아니다. 사람이 들어올 때마다 모두에게 알리지 않는다.
    if (m.message_type === "MEMBER_JOINED") return;
    return decision(
      p,
      m.channel_id,
      m.message_id,
      m.author.user_id,
      mentionBits(m.text, p.userId, m.role_mention),
      m.author.nickname,
      m.text,
    );
  }
  return decision(
    p,
    data.channel_id,
    data.message_id,
    data.from_user.user_id,
    1,
    data.from_user.nickname,
    data.text,
  );
}
/** 1:1 DM은 계정 기본값과 대화별 끄기를 따른다. 차단한 사이의 지난 글은 알리지 않는다. */
export function allowsDirect(p: Preferences, channel: string) {
  return (
    p.mode === "ALL" &&
    !p.mutedDms.includes(channel) &&
    !!p.dms?.some((d) => d.channelId === channel && d.canWrite)
  );
}
export function recoveredNotice(p: Preferences, m: ChatMessage) {
  if (m.joined || m.deleted || m.sharedLater) return;
  if (p.dms?.some((d) => d.channelId === m.channelId))
    return m.authorId === p.userId
      ? undefined
      : {
          key: JSON.stringify([p.userId, m.channelId, m.id]),
          allowed: allowsDirect(p, m.channelId),
          mention: false,
        };
  return decision(
    p,
    m.channelId,
    m.id,
    m.authorId,
    m.editedAt ? 0 : mentionBits(m.text, p.userId, m.roleMention),
    m.nickname,
    m.text,
  );
}
function decision(
  p: Preferences,
  channelId: string,
  messageId: string,
  authorId: string,
  bits: number,
  nickname?: string,
  text?: string,
) {
  const target = p.targets.find((t) => t.channelId === channelId);
  if (!target || authorId === p.userId) return;
  const mask =
    p.targets.find((t) => t.serverId === target.serverId && !t.channelId)
      ?.mentionMask ?? 7;
  const mention = bits !== 0;
  return {
    key: JSON.stringify([p.userId, channelId, messageId]),
    channelId,
    nickname,
    text,
    allowed: (!mention || !!(mask & bits)) && allows(p, target, mention),
    mention,
  };
}

export function compact(text: string, limit: number) {
  const clean = text.replace(/\s+/g, " ").trim();
  const chars = Array.from(clean);
  return chars.length > limit
    ? chars.slice(0, limit - 1).join("") + "…"
    : clean;
}

// 원문은 메모리에서만 다루고 멘션 토큰이 시스템 알림에 노출되지 않게 한다.
export function preview(
  n: NonNullable<ReturnType<typeof notice>>,
  target: Target,
  nameFor: (id: string) => string | undefined,
) {
  const sender = compact(n.nickname ?? "", 32) || "멤버";
  const server = compact(target.serverName, 32);
  const channel = compact(target.channelName ?? "", 32);
  const text = maskSpoilers(n.text ?? "").replace(
    /<@([^<>\s]+)>/g,
    (_, id: string) => "@" + (nameFor(id) || "멤버"),
  );
  return {
    title: sender + " · " + server + " #" + channel,
    body: compact(text, 100) || (n.mention ? "나를 멘션했어요." : "새 메시지"),
  };
}
