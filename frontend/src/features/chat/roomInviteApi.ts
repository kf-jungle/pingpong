import { z } from "zod";
import { ApiError, createApi } from "../../shared/api/client";
import { sessionFetch } from "../../shared/api/session";
import { noteLoginRequired } from "../account/account";
import { memberPathId } from "../moderation/memberApi";
import { roomIdSchema } from "../room/roomSchemas";
import { inviteStatus } from "./messageApi";

const request = createApi((path, init) =>
  sessionFetch(path, { ...init, cache: "no-store" }),
);
const state = z.object({ status: inviteStatus });
const resolved = z.union([
  z
    .object({
      status: z.literal("ACTIVE").optional(),
      invite_code: roomIdSchema,
    })
    .transform((v) => ({ status: "ACTIVE" as const, code: v.invite_code })),
  z.object({ status: inviteStatus.exclude(["ACTIVE"]) }),
]);

function failure(error: unknown, signal: AbortSignal) {
  signal.throwIfAborted();
  noteLoginRequired(error);
  if (error instanceof ApiError) {
    if (error.code === "ROOM_FULL") return { status: "FULL" as const };
    if (error.code === "INVITE_EXPIRED" || error.code === "INVITE_NOT_FOUND")
      return { status: "EXPIRED" as const };
    if (error.status === 403) return { status: "REVOKED" as const };
  }
  throw error;
}

export function latestInvite(id: string, signal: AbortSignal) {
  return request("R139", state, {
    params: { invite_id: memberPathId.parse(id) },
    signal,
  }).catch((error: unknown) => failure(error, signal));
}

// 코드는 일반 조회 캐시나 메시지에 넣지 않고 참여를 누른 시점에만 교환한다.
export function resolveInvite(id: string, signal: AbortSignal) {
  return request("R140", resolved, {
    params: { invite_id: memberPathId.parse(id) },
    signal,
  }).catch((error: unknown) => failure(error, signal));
}
