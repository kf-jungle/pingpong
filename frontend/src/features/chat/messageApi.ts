import { z } from "zod";
import { createApi } from "../../shared/api/client";
import { sessionFetch } from "../../shared/api/session";
import { noteLoginRequired } from "../account/account";
import { memberPathId } from "../moderation/memberApi";

export const sequence = z.string().regex(/^(0|[1-9][0-9]{0,18})$/);
export const inviteStatus = z.enum(["ACTIVE", "FULL", "EXPIRED", "REVOKED"]);
const roomInvite = z
  .object({
    invite_id: memberPathId,
    room_id: memberPathId,
    room_name: z.string().regex(/\S/),
    status: inviteStatus,
  })
  .transform((v) => ({
    inviteId: v.invite_id,
    roomId: v.room_id,
    roomName: v.room_name,
    status: v.status,
  }));
export type RoomInvite = z.infer<typeof roomInvite>;

export const emojis = ["👍", "👎", "❤️", "😂", "😢", "✅"] as const;
export const reaction = z.object({
  emoji: z.enum(emojis),
  count: z.number().int().positive(),
  mine: z.boolean(),
});
export type Reaction = z.infer<typeof reaction>;
export const message = z
  .object({
    channel_id: memberPathId,
    message_id: memberPathId,
    channel_seq: sequence,
    text: z.string(),
    reply_to_id: memberPathId.nullish(),
    thread_root_id: memberPathId.nullish(),
    reply_count: z.number().int().nonnegative().optional(),
    deleted: z.boolean().optional(),
    shared: z.boolean().optional(),
    thread_seq: sequence.nullish(),
    shared_later: z.boolean().optional(),
    role_mention: z.boolean().optional(),
    quote: z
      .object({
        seq: sequence,
        nickname: z.string(),
        text: z.string(),
        edited: z.boolean(),
      })
      .nullish(),
    message_type: z
      .enum(["TEXT", "ROOM_INVITE", "PIN_NOTICE", "MEMBER_JOINED"])
      .optional(),
    room_invite: roomInvite.nullish(),
    reactions: z.array(reaction).optional(),
    pinned: z.boolean().optional(),
    reaction_version: z.number().int().nonnegative().optional(),
    pin_notice: z
      .object({
        target_id: memberPathId,
        target_seq: sequence,
        released: z.boolean(),
      })
      .nullish(),
    author: z.object({ user_id: memberPathId, nickname: z.string() }),
    edited_at: z.iso.datetime({ offset: true }).nullish(),
    created_at: z.iso.datetime({ offset: true }),
  })
  .refine((v) => (v.message_type === "PIN_NOTICE") === !!v.pin_notice)
  .refine((v) => (v.message_type === "ROOM_INVITE") === !!v.room_invite)
  .transform((v) => ({
    ...(v.pin_notice
      ? {
          notice: {
            targetId: v.pin_notice.target_id,
            targetSeq: v.pin_notice.target_seq,
            released: v.pin_notice.released,
          },
        }
      : {}),
    ...(v.reactions ? { reactions: v.reactions } : {}),
    ...(v.reaction_version !== undefined
      ? { version: v.reaction_version }
      : {}),
    ...(v.pinned !== undefined ? { pinned: v.pinned } : {}),
    ...(v.room_invite ? { roomInvite: v.room_invite } : {}),
    // 작성자가 서버에 들어왔다. 본문은 환영 문구이고 비어 있을 수 있다.
    ...(v.message_type === "MEMBER_JOINED" ? { joined: true } : {}),
    ...(v.thread_root_id ? { root: v.thread_root_id } : {}),
    ...(v.reply_to_id ? { reply: v.reply_to_id } : {}),
    ...(v.quote ? { quote: v.quote } : {}),
    ...(v.deleted ? { deleted: true } : {}),
    ...(v.reply_count ? { replyCount: v.reply_count } : {}),
    ...(v.shared ? { shared: true } : {}),
    ...(v.thread_seq ? { threadSeq: v.thread_seq } : {}),
    ...(v.shared_later ? { sharedLater: true } : {}),
    ...(v.role_mention ? { roleMention: true } : {}),
    id: v.message_id,
    channelId: v.channel_id,
    seq: v.channel_seq,
    text: v.text,
    authorId: v.author.user_id,
    nickname: v.author.nickname,
    createdAt: v.created_at,
    ...(v.edited_at ? { editedAt: v.edited_at } : {}),
  }));
export type ChatMessage = z.infer<typeof message> & {
  // 개인 소켓이 서버 채널과 구분해 준 1:1·그룹 대화의 글이다.
  direct?: boolean;
  group?: boolean;
};
const created = z.object({
  type: z.literal("message.created"),
  data: z.object({
    message,
    channel_type: z.enum(["direct", "group"]).optional(),
  }),
});
export function parseCreated(event: unknown): ChatMessage | undefined {
  const data = created.safeParse(event).data?.data;
  if (!data) return;
  return {
    ...data.message,
    ...(data.channel_type || data.message.roomInvite ? { direct: true } : {}),
    ...(data.channel_type === "group" ? { group: true } : {}),
  };
}
export const chatApi = createApi((path, init) =>
  sessionFetch(path, { ...init, cache: "no-store" }),
);
function authError(error: unknown): never {
  noteLoginRequired(error);
  throw error;
}
const page = z.object({
  items: z.array(message),
  direct_can_write: z.boolean().optional(),
  next_before: sequence.nullable(),
  next_after: sequence.nullable(),
  through: sequence,
});
export function historyPage(
  channelId: string,
  query: Record<string, string>,
  signal: AbortSignal,
) {
  return chatApi(
    "R079",
    page
      .refine((v) => v.items.every((m) => m.channelId === channelId))
      .transform((v) => ({
        items: v.items,
        directCanWrite: v.direct_can_write,
        before: v.next_before,
        after: v.next_after,
        through: v.through,
      })),
    { params: { channel_id: memberPathId.parse(channelId) }, query, signal },
  ).catch(authError);
}
export function shareReply(m: ChatMessage) {
  return chatApi(
    "R150",
    message.refine(
      (x) => x.id === m.id && x.channelId === m.channelId && !!x.shared,
    ),
    { params: { channel_id: m.channelId, message_id: m.id } },
  ).catch(authError);
}
export type References = {
  reply_to_id?: string;
  thread_root_id?: string;
  share_to_channel?: boolean;
};
export function sendMessage(
  channelId: string,
  clientId: string,
  text: string,
  refs?: References,
) {
  return chatApi(
    "R080",
    message.refine((m) => m.channelId === channelId),
    {
      params: { channel_id: memberPathId.parse(channelId) },
      body: { client_message_id: clientId, text, ...refs },
    },
  ).catch(authError);
}

// 복구 시작 시점의 상한을 고정해 새 글이 계속 와도 이번 복구는 끝난다.
export async function recover(
  channel: string,
  start: string,
  through: string,
  signal: AbortSignal,
  receive: (items: ChatMessage[]) => Promise<void>,
) {
  let after = start;
  while (BigInt(after) < BigInt(through)) {
    signal.throwIfAborted();
    const page = await historyPage(
      channel,
      { after, through, limit: "100", include_threads: "true" },
      signal,
    );
    signal.throwIfAborted();
    const end = page.after ?? through;
    if (
      page.through !== through ||
      BigInt(end) <= BigInt(after) ||
      BigInt(end) > BigInt(through) ||
      page.items.some(
        (m) => BigInt(m.seq) <= BigInt(after) || BigInt(m.seq) > BigInt(end),
      )
    )
      throw new Error("INVALID_CURSOR");
    await receive(page.items);
    after = end;
  }
}

export function mergeMessages(previous: ChatMessage[], next: ChatMessage[]) {
  const unique = new Map(previous.map((m) => [m.id, m]));
  for (const m of next) {
    const prior = unique.get(m.id);
    // 본문과 반응은 서로 다른 순서로 도착할 수 있다.
    const body =
      prior?.editedAt &&
      (!m.editedAt || revision(prior.editedAt) > revision(m.editedAt))
        ? prior
        : m;
    const counts = prior && (prior.version ?? 0) > (m.version ?? 0) ? prior : m;
    const merged =
      body === counts
        ? body
        : { ...body, reactions: counts.reactions, version: counts.version };
    unique.set(
      m.id,
      prior?.notice?.released && m.notice
        ? { ...merged, notice: prior.notice }
        : merged,
    );
  }
  return [...unique.values()].sort(
    (a, b) => a.seq.length - b.seq.length || a.seq.localeCompare(b.seq),
  );
}

// 현재 열린 화면만 본문을 구독한다. 다른 채널의 대화는 메모리에 쌓지 않는다.
type Subscriber = (user: string, channel: string, items: ChatMessage[]) => void;
const subscribers = new Set<Subscriber>();
export function subscribeMessages(listener: Subscriber) {
  subscribers.add(listener);
  return () => {
    subscribers.delete(listener);
  };
}
export function emitMessages(
  user: string,
  channel: string,
  items: ChatMessage[],
) {
  for (const listener of subscribers) listener(user, channel, items);
}

// PostgreSQL의 마이크로초까지 비교해 같은 밀리초의 역순 도착도 구분한다.
function revision(iso: string) {
  const micros =
    iso
      .match(/\.(\d+)/)?.[1]
      .padEnd(6, "0")
      .slice(3, 6) ?? "0";
  return BigInt(Date.parse(iso)) * 1000n + BigInt(micros);
}

// 수정 응답과 W13에는 조회자별 반응이 없다. W15보다 먼저 도착해도 반응 순번을 올리지 않는다.
function textUpdate(m: ChatMessage) {
  return { ...m, reactions: undefined, version: undefined };
}
const changes = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("message.updated"),
    data: z.object({ message: message.refine((m) => !!m.editedAt) }),
  }),
  z.object({
    type: z.literal("message.deleted"),
    data: z.object({ channel_id: memberPathId, message_id: memberPathId }),
  }),
]);
export type ChatChange = {
  channelId: string;
  id: string;
  updated?: ChatMessage;
};
export function parseChange(value: unknown): ChatChange | undefined {
  const event = changes.safeParse(value).data;
  if (!event) return;
  if (event.type === "message.deleted")
    return { channelId: event.data.channel_id, id: event.data.message_id };
  const updated = textUpdate(event.data.message);
  return { channelId: updated.channelId, id: updated.id, updated };
}
type ChangeListener = (user: string, change?: ChatChange) => void;
const listeners = new Set<ChangeListener>();
export function onChange(listener: ChangeListener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
export function emitChange(user: string, change?: ChatChange) {
  for (const listener of listeners) listener(user, change);
}
export async function changeMessage(
  user: string,
  m: ChatMessage,
  text?: string,
) {
  const params = { channel_id: m.channelId, message_id: m.id };
  if (text === undefined) {
    await chatApi("R082", z.undefined(), { params }).catch(authError);
    emitChange(user, { channelId: m.channelId, id: m.id });
  } else {
    const updated = await chatApi(
      "R081",
      message.refine((x) => x.channelId === m.channelId && x.id === m.id),
      { params, body: { text } },
    ).catch(authError);
    emitChange(user, {
      channelId: m.channelId,
      id: m.id,
      updated: textUpdate(updated),
    });
  }
}
