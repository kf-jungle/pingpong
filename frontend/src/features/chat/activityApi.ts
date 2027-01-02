import { z } from "zod";
import { ApiError } from "../../shared/api/client";
import { memberPathId } from "../moderation/memberApi";
import {
  chatApi,
  emojis,
  message,
  sequence,
  type ChatMessage,
  type Reaction,
} from "./messageApi";

const pins = z
  .object({
    items: z.array(message).max(10),
    can_pin: z.boolean(),
    can_unpin: z.boolean(),
    can_react: z.boolean(),
  })
  .transform((v) => ({
    items: v.items,
    canPin: v.can_pin,
    canUnpin: v.can_unpin,
    canReact: v.can_react,
  }));
export type Pins = z.output<typeof pins>;
export function getPins(channel: string, signal?: AbortSignal) {
  return chatApi(
    "R086",
    pins.refine((v) => v.items.every((m) => m.channelId === channel)),
    { params: { channel_id: channel }, signal },
  );
}
export function changePin(m: ChatMessage, add: boolean) {
  return chatApi(add ? "R087" : "R088", z.undefined(), {
    params: { channel_id: m.channelId, message_id: m.id },
  });
}
export function changeReaction(m: ChatMessage, emoji: string, add: boolean) {
  return chatApi(add ? "R084" : "R085", z.undefined(), {
    params: { channel_id: m.channelId, message_id: m.id, emoji },
  });
}
export function people(
  m: ChatMessage,
  emoji: string,
  limit: number,
  after: string,
  signal: AbortSignal,
) {
  return chatApi(
    "R149",
    z.object({
      items: z.array(
        z
          .object({
            user_id: memberPathId,
            nickname: z.string(),
            cursor: sequence,
          })
          .transform((v) => ({
            userId: v.user_id,
            nickname: v.nickname,
            cursor: v.cursor,
          })),
      ),
      more: z.boolean(),
    }),
    {
      params: { channel_id: m.channelId, message_id: m.id, emoji },
      query: { limit: String(limit), after },
      signal,
    },
  );
}
export function problem(e: unknown) {
  if (e instanceof ApiError) {
    if (e.code === "PIN_LIMIT_REACHED")
      return "기존 고정을 해제한 뒤 다시 시도해 주세요.";
    if (e.status === 403) return "권한이 없어요.";
    if (e.status === 404) return "메시지를 찾을 수 없어요.";
  }
  return "요청을 처리하지 못했어요. 다시 시도해 주세요.";
}
const event = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("reaction.updated"),
    data: z.object({
      channel_id: memberPathId,
      message_id: memberPathId,
      emoji: z.enum(emojis),
      count: z.number().int().nonnegative(),
      counts: z
        .array(
          z.object({
            emoji: z.enum(emojis),
            count: z.number().int().positive(),
          }),
        )
        .max(6),
      version: z.number().int().positive(),
      mine: z.boolean().optional(),
    }),
  }),
  z.object({
    type: z.literal("thread.shared"),
    data: z.object({ channel_id: memberPathId, message }),
  }),
  z.object({
    type: z.literal("pin.updated"),
    data: z.object({
      channel_id: memberPathId,
      message_id: memberPathId,
      pinned: z.boolean(),
      notice: message,
    }),
  }),
]);
type ActivityEvent = z.output<typeof event>;
type Listener = (user: string, change?: ActivityEvent) => void;
const listeners = new Set<Listener>();
export function watchActivity(listener: Listener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
export function refreshActivity(user: string) {
  for (const listen of listeners) listen(user);
}
export function dispatchActivity(user: string, input: unknown) {
  const change = event.safeParse(input).data;
  if (!change) return false;
  if (
    change.type === "thread.shared" &&
    (change.data.message.channelId !== change.data.channel_id ||
      !change.data.message.shared ||
      !change.data.message.root)
  )
    return false;
  if (
    change.type === "pin.updated" &&
    (change.data.notice.channelId !== change.data.channel_id ||
      change.data.notice.notice?.targetId !== change.data.message_id)
  )
    return false;
  for (const listen of listeners) listen(user, change);
  return true;
}
type Counts = Extract<ActivityEvent, { type: "reaction.updated" }>["data"];
export function applyCounts(m: ChatMessage, v: Counts): ChatMessage {
  if (
    m.id !== v.message_id ||
    m.channelId !== v.channel_id ||
    (m.version ?? 0) >= v.version
  )
    return m;
  const reactions: Reaction[] = v.counts.map((c) => ({
    ...c,
    mine:
      v.emoji === c.emoji && v.mine !== undefined
        ? v.mine
        : !!m.reactions?.some((r) => r.emoji === c.emoji && r.mine),
  }));
  return { ...m, reactions, version: v.version };
}
