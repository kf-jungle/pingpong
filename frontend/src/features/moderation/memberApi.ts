import { z } from "zod";
import { ApiError, createApi } from "../../shared/api/client";
import { sessionFetch } from "../../shared/api/session";
import { noteLoginRequired } from "../account/account";

// 점 경로는 URL 생성 시 상위 경로로 해석될 수 있다.
export const memberPathId = z.string().regex(/^(?!\.{1,2}$)[^\s/\\]+$/);
const member = z
  .object({
    user_id: memberPathId,
    nickname: z.string().regex(/\S/),
    tag: z.string().regex(/^\d{4}$/),
    role: z.enum(["owner", "admin", "member"]),
  })
  .transform(({ user_id, ...rest }) => ({ userId: user_id, ...rest }));

const roster = z
  .object({
    server_id: memberPathId,
    server_name: z.string().regex(/\S/),
    can_assign_admin: z.boolean(),
    members: z.array(member),
  })
  .refine(
    ({ members }) =>
      members.filter((m) => m.role === "owner").length === 1 &&
      new Set(members.map((m) => m.userId)).size === members.length,
  )
  .transform(({ server_id, server_name, can_assign_admin, members }) => ({
    serverId: server_id,
    serverName: server_name,
    canAssignAdmin: can_assign_admin,
    members,
  }));

const request = createApi((path, init) =>
  sessionFetch(path, { ...init, cache: "no-store" }),
);

// 이전 회원 상태가 남아 있으면 로그인 화면에서 다시 홈으로 이동한다.
function handleMemberError(error: unknown): never {
  if (error instanceof ApiError && error.code === "LOGIN_REQUIRED") {
    noteLoginRequired(error);
  }
  throw error;
}

export function listMembers(serverId: string, signal: AbortSignal) {
  return request(
    "R072",
    roster.refine((data) => data.serverId === serverId),
    { params: { server_id: serverId }, signal },
  ).catch(handleMemberError);
}

export function changeAdmin(serverId: string, userId: string, assign: boolean) {
  return request(assign ? "R077" : "R078", z.undefined(), {
    params: { server_id: serverId, user_id: userId, role_id: "admin" },
  }).catch(handleMemberError);
}
