import { z } from "zod";
import { ApiError } from "../../shared/api/client";
import { memberPathId } from "../moderation/memberApi";
import { request, rulesFields, server, serverError } from "./serverApi";

const code = z.string().regex(/^[A-Za-z0-9_-]+$/);
const invite = z
  .object({
    code,
    invite_url: z.url({ protocol: /^https?$/ }),
    created_by: memberPathId,
    expires_at: z.iso.datetime().nullable(),
    can_delete: z.boolean(),
  })
  .transform((v) => ({
    code: v.code,
    url: v.invite_url,
    createdBy: v.created_by,
    expiresAt: v.expires_at,
    canDelete: v.can_delete,
  }));
const preview = z
  .object({
    server_id: memberPathId,
    name: z.string().regex(/\S/),
    member_count: z.number().int().nonnegative(),
    ...rulesFields,
  })
  .transform((v) => ({
    serverId: v.server_id,
    name: v.name,
    memberCount: v.member_count,
    rules: v.rules,
    rulesVersion: v.rules_version,
  }));

export type ServerInvite = z.infer<typeof invite>;
export type InviteExpiry = "day" | "week" | "never";

export const serverInvitePath = (inviteCode: string) => "/s/" + inviteCode;

/** 서버 초대 주소면 코드를, 아니면 null을 돌려준다. */
export function serverInviteFromPath(path: string) {
  return path.startsWith("/s/") ? path.slice(3).replace(/\/$/, "") : null;
}

/** 초대할 권한이 없으면 null이다. */
export async function listInvites(serverId: string, signal: AbortSignal) {
  try {
    const { items } = await request(
      "R059",
      z.object({ items: z.array(invite) }),
      {
        params: { server_id: serverId },
        signal,
      },
    );
    return items;
  } catch (error) {
    if (error instanceof ApiError && error.code === "FORBIDDEN") return null;
    throw error;
  }
}

/** 화면은 목록을 다시 받아 그린다. 링크가 요청 기록에 남지 않게 돌려주지 않는다. */
export async function createInvite(serverId: string, expiresIn: InviteExpiry) {
  await request("R058", invite, {
    params: { server_id: serverId },
    body: { expires_in: expiresIn },
  });
}

export function deleteInvite(serverId: string, inviteCode: string) {
  return request("R060", z.undefined(), {
    params: { server_id: serverId, code: inviteCode },
  });
}

export async function previewInvite(inviteCode: string, signal: AbortSignal) {
  // 주소를 잘라 붙여 넣은 링크는 서버에 묻지 않아도 없는 초대다.
  if (!code.safeParse(inviteCode).success)
    throw new ApiError("INVITE_NOT_FOUND", 404);
  return request("R061", preview, { params: { code: inviteCode }, signal });
}

/**
 * 다른 탭에서 계정이 바뀌었으면 서버가 거절하도록 초대 화면을 연 회원을 함께 보낸다.
 * 규칙이 있는 서버는 동의한 규칙의 번호도 보낸다.
 */
export function joinServer(
  inviteCode: string,
  userId: string,
  rulesVersion?: number,
) {
  return request("R062", server, {
    params: { code: inviteCode },
    body: { expected_user_id: userId, rules_version: rulesVersion },
  });
}

export function inviteError(error: unknown) {
  switch (error instanceof ApiError ? error.code : undefined) {
    case "INVITE_NOT_FOUND":
      return "없는 초대 링크예요. 주소를 다시 확인해 주세요.";
    case "INVITE_EXPIRED":
      return "만료된 초대 링크예요. 초대한 사람에게 새 링크를 부탁해 주세요.";
    default:
      return serverError(error);
  }
}

/** 다시 시도해도 결과가 같은 링크다. */
export const inviteEnded = (error: unknown) =>
  error instanceof ApiError &&
  (error.code === "INVITE_NOT_FOUND" || error.code === "INVITE_EXPIRED");
