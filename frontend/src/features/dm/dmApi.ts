import { translate, type Locale } from "../../shared/display/language";
import { z } from "zod";
import { ApiError, createApi } from "../../shared/api/client";
import { sessionFetch } from "../../shared/api/session";
import { noteLoginRequired } from "../account/account";
import { message, type ChatMessage } from "../chat/messageApi";
import { user } from "../friends/friendApi";
import { memberPathId } from "../moderation/memberApi";
import { entryOutcomeUnknown } from "../room/roomApi";

/** 나를 포함한 그룹 인원이다. */
export const maxDmMembers = 10;
/** 서버와 채널 이름과 같은 제한이다. */
export const maxDmName = 26;

const dm = z
  .object({
    channel_id: memberPathId,
    type: z.enum(["direct", "group"]),
    name: z.string().regex(/\S/).nullable(),
    members: z.array(user).min(1),
    last_message: message.nullable(),
  })
  .refine((v) => !v.last_message || v.last_message.channelId === v.channel_id)
  .transform((v) => ({
    channelId: v.channel_id,
    type: v.type,
    name: v.name,
    members: v.members,
    lastMessage: v.last_message as ChatMessage | null,
  }));
export type Dm = z.infer<typeof dm>;

const page = z
  .object({ items: z.array(dm), next_before: memberPathId.nullable() })
  .transform((v) => ({ items: v.items, nextBefore: v.next_before }));
export type DmPage = z.infer<typeof page>;

const api = createApi((path, init) =>
  sessionFetch(path, { ...init, cache: "no-store" }),
);
function authError(error: unknown): never {
  noteLoginRequired(error);
  throw error;
}
const one = (channelId: string) => ({
  params: { channel_id: memberPathId.parse(channelId) },
});
const sameDm = (channelId: string) =>
  dm.refine((v) => v.channelId === channelId);

export function listDms(before: string | null, signal: AbortSignal) {
  return api("R106", page, {
    query: before ? { before } : undefined,
    signal,
  }).catch(authError);
}
export function getDm(channelId: string, signal?: AbortSignal) {
  return api("R143", sameDm(channelId), { ...one(channelId), signal }).catch(
    authError,
  );
}
/** 한 명이면 기존 1:1 대화를 그대로 돌려준다. 그룹은 부를 때마다 새로 만들어진다. */
export function openDm(userIds: string[], name?: string) {
  return api("R105", dm, { body: { user_ids: userIds, name } }).catch(
    authError,
  );
}
export function hideDm(channelId: string) {
  return api("R107", z.undefined(), one(channelId)).catch(authError);
}

// 응답만 끊겼으면 이미 바뀌었을 수 있다. 대화를 다시 읽어 원하던 결과면 성공으로 본다.
async function confirmed(
  channelId: string,
  request: Promise<Dm>,
  applied: (dm: Dm) => boolean,
) {
  try {
    return await request.catch(authError);
  } catch (error) {
    if (!entryOutcomeUnknown(error)) throw error;
    const latest = await getDm(channelId).catch(() => {
      throw error;
    });
    if (!applied(latest)) throw error;
    return latest;
  }
}
/** null이면 이름을 지운다. */
export function renameDm(channelId: string, name: string | null) {
  return confirmed(
    channelId,
    api("R144", sameDm(channelId), { ...one(channelId), body: { name } }),
    (latest) => latest.name === name,
  );
}
export function addDmMembers(channelId: string, userIds: string[]) {
  return confirmed(
    channelId,
    api("R145", sameDm(channelId), {
      ...one(channelId),
      body: { user_ids: userIds },
    }),
    (latest) =>
      userIds.every((id) => latest.members.some((m) => m.userId === id)),
  );
}

export const noAccess = (error: unknown) =>
  error instanceof ApiError && error.status === 403;

export async function leaveDm(channelId: string) {
  try {
    await api("R146", z.undefined(), one(channelId)).catch(authError);
  } catch (error) {
    // 403이면 이미 나간 그룹이다.
    if (noAccess(error)) return;
    if (!entryOutcomeUnknown(error)) throw error;
    // 목록은 나눠서 오고 숨긴 그룹이 빠지므로 그 대화 한 건을 직접 확인한다.
    const left = await getDm(channelId).then(() => false, noAccess);
    if (!left) throw error;
  }
}

const updated = z.object({
  type: z.literal("dm.updated"),
  data: z.object({ channel_id: memberPathId }),
});
/** 그룹의 이름이나 참여자가 바뀐 대화방 번호다. */
export function updatedDm(event: unknown) {
  return updated.safeParse(event).data?.data.channel_id;
}

export function dmPath(channelId: string) {
  return "/screens/dm?" + new URLSearchParams({ channel_id: channelId });
}

export function dmTitle(dm: Dm, userId: string, locale: Locale = "ko") {
  const others = dm.members.filter((m) => m.userId !== userId);
  if (dm.type === "direct" && others[0])
    return others[0].nickname + " #" + others[0].tag;
  if (dm.name) return dm.name;
  if (!others.length) return translate(locale, "나만 남은 대화");
  const names = others.slice(0, 2).map((m) => m.nickname);
  return (
    names.join(", ") +
    (others.length > 2 ? translate(locale, " 외 {0}명", others.length - 2) : "")
  );
}

export function dmPreview({ lastMessage, type }: Dm, locale: Locale = "ko") {
  if (!lastMessage) return translate(locale, "아직 메시지가 없어요.");
  if (lastMessage.roomInvite) return translate(locale, "파티 초대");
  const text =
    lastMessage.text.replace(/<@[^<>\s]+>/g, "@" + translate(locale, "멤버")) ||
    (lastMessage.media?.gif
      ? "GIF"
      : lastMessage.media
        ? translate(locale, "스티커")
        : translate(locale, "첨부 파일"));
  return type === "group" ? lastMessage.nickname + ": " + text : text;
}

export function dmError(error: unknown, messages: Record<string, string> = {}) {
  if (entryOutcomeUnknown(error)) return "결과를 확인하지 못했어요.";
  const code = error instanceof ApiError ? error.code : "";
  if (Object.hasOwn(messages, code)) return messages[code];
  switch (code) {
    case "CANNOT_MESSAGE":
      return "이 사용자에게 메시지를 보낼 수 없어요.";
    case "FORBIDDEN":
      return "이 대화를 볼 수 없어요.";
    case "USER_NOT_FOUND":
      return "찾을 수 없는 회원이에요.";
    case "LOGIN_REQUIRED":
      return "로그인이 만료됐어요. 다시 로그인해 주세요.";
  }
  return "처리하지 못했어요. 다시 시도해 주세요.";
}
