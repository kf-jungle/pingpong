import { z } from "zod";
import { ApiError, createApi } from "../../shared/api/client";
import { sessionFetch } from "../../shared/api/session";
import { currentMember, noteLoginRequired } from "../account/account";

// 점 경로는 URL 생성 시 상위 경로로 해석될 수 있다.
export const memberPathId = z.string().regex(/^(?!\.{1,2}$)[^\s/\\]+$/);
const customId = memberPathId.refine(
  (id) => !["admin", "owner", "member"].includes(id),
);
const identity = {
  user_id: memberPathId,
  nickname: z.string().regex(/\S/),
  tag: z.string().regex(/^\d{4}$/),
};
const member = z
  .object({
    ...identity,
    can_delete_messages: z.boolean().optional(),
    role_ids: z
      .array(customId)
      .refine((ids) => new Set(ids).size === ids.length)
      .optional(),
    can_moderate: z.boolean().optional(),
    timeout_until: z.iso.datetime().nullable().optional(),
    role: z.enum(["owner", "admin", "member"]),
    status: z.string().optional(),
  })
  .transform(
    ({
      user_id,
      role_ids,
      can_delete_messages,
      can_moderate,
      timeout_until,
      ...rest
    }) => ({
      userId: user_id,
      roleIds: role_ids,
      canDeleteMessages: can_delete_messages,
      canModerate: can_moderate,
      timeoutUntil: timeout_until,
      ...rest,
    }),
  );

const roster = z
  .object({
    server_id: memberPathId,
    server_name: z.string().regex(/\S/),
    can_moderate: z.boolean().optional(),
    can_assign_admin: z.boolean(),
    members: z.array(member),
  })
  .refine(
    ({ members }) =>
      members.filter((m) => m.role === "owner").length === 1 &&
      new Set(members.map((m) => m.userId)).size === members.length,
  )
  .transform(
    ({ server_id, server_name, can_assign_admin, can_moderate, members }) => ({
      serverId: server_id,
      serverName: server_name,
      canAssignAdmin: can_assign_admin,
      canModerate: can_moderate,
      members,
    }),
  );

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

// 계정 전환이나 화면 이탈 전에 보낸 조회가 현재 계정까지 로그아웃시키지 않도록 한다.
function listError(signal: AbortSignal) {
  const viewer = currentMember()?.userId;
  return (error: unknown) => {
    if (signal.aborted || viewer !== currentMember()?.userId) throw error;
    return handleMemberError(error);
  };
}

export function listMembers(serverId: string, signal: AbortSignal) {
  return request(
    "R072",
    roster.refine((data) => data.serverId === serverId),
    { params: { server_id: serverId }, signal },
  ).catch(listError(signal));
}

export function changeRole(
  serverId: string,
  userId: string,
  assign: boolean,
  roleId: string,
) {
  return request(assign ? "R077" : "R078", z.undefined(), {
    params: { server_id: serverId, user_id: userId, role_id: roleId },
  }).catch(handleMemberError);
}

export function changeAdmin(serverId: string, userId: string, assign: boolean) {
  return changeRole(serverId, userId, assign, "admin");
}

const role = z
  .object({
    role_id: customId,
    name: z.string().regex(/\S/).max(40),
    color: z.string().regex(/^#[a-fA-F0-9]{6}$/),
    position: z.number().int().positive(),
    manage_members: z.boolean(),
    manage_channels: z.boolean(),
    create_invites: z.boolean(),
    manage_glossary: z.boolean(),
    manage_messages: z.boolean().optional(),
    pin_messages: z.boolean().optional(),
  })
  .transform(
    ({
      role_id,
      name,
      color,
      position,
      manage_members,
      manage_channels,
      create_invites,
      manage_glossary,
      manage_messages,
      pin_messages,
    }) => ({
      roleId: role_id,
      name,
      color,
      position,
      manageMembers: manage_members,
      manageChannels: manage_channels,
      createInvites: create_invites,
      manageGlossary: manage_glossary,
      manageMessages: manage_messages ?? false,
      pinMessages: pin_messages ?? false,
    }),
  );
export type Role = z.output<typeof role>;
export type RoleDetails = Omit<Role, "position" | "roleId">;

export async function mentionRoles(serverId: string, signal: AbortSignal) {
  return (
    await request(
      "R073",
      z.object({ server_id: z.literal(serverId), roles: z.array(role) }),
      { params: { server_id: serverId }, signal },
    ).catch(handleMemberError)
  ).roles;
}
export async function listRoleSettings(serverId: string, signal: AbortSignal) {
  const members = await listMembers(serverId, signal);
  const roles = await mentionRoles(serverId, signal);
  const ids = new Set(roles.map((r) => r.roleId));
  // 두 조회 사이에 역할이 바뀌면 잘못된 배정을 표시하지 않고 새로 읽도록 한다.
  if (
    ids.size !== roles.length ||
    roles.some((r, i) => r.position !== i + 1) ||
    members.members.some((m) => !m.roleIds?.every((id) => ids.has(id)))
  ) {
    throw new ApiError("INVALID_RESPONSE", 200);
  }
  return { ...members, roles };
}

export function saveRole(
  serverId: string,
  details: Partial<RoleDetails> | { position: number },
  roleId?: string,
) {
  const body =
    "position" in details
      ? details
      : {
          name: details.name,
          color: details.color,
          manage_members: details.manageMembers,
          manage_channels: details.manageChannels,
          create_invites: details.createInvites,
          manage_glossary: details.manageGlossary,
          manage_messages: details.manageMessages,
          pin_messages: details.pinMessages,
        };
  return request(
    roleId ? "R075" : "R074",
    role.refine((r) => !roleId || r.roleId === roleId),
    {
      params: { server_id: serverId, ...(roleId && { role_id: roleId }) },
      body,
    },
  ).catch(handleMemberError);
}

export function deleteRole(serverId: string, roleId: string) {
  return request("R076", z.undefined(), {
    params: { server_id: serverId, role_id: roleId },
  }).catch(handleMemberError);
}

const bans = z.object({
  server_id: memberPathId,
  items: z
    .array(
      z
        .object({
          ...identity,
          banned_at: z.iso.datetime(),
          can_unban: z.boolean(),
        })
        .transform(({ user_id, nickname, tag, banned_at, can_unban }) => ({
          userId: user_id,
          nickname,
          tag,
          bannedAt: banned_at,
          canUnban: can_unban,
        })),
    )
    .refine(
      (items) =>
        new Set(items.map((item) => item.userId)).size === items.length,
    ),
});

export function listBans(serverId: string, signal: AbortSignal) {
  return request(
    "R125",
    bans
      .refine((data) => data.server_id === serverId)
      .transform((data) => data.items),
    {
      params: { server_id: serverId },
      signal,
    },
  ).catch(listError(signal));
}

const moderationEndpoints = {
  timeout: "R122",
  clear: "R123",
  kick: "R124",
  ban: "R126",
  unban: "R127",
  leave: "R148",
} as const;

export type ModerationAction = keyof typeof moderationEndpoints;
export type ModerationRequest = {
  action: ModerationAction;
  userId: string;
  reason?: string;
  durationSeconds?: number;
  expectedTimeoutUntil?: string;
  expectedBannedAt?: string;
};

export function moderate(
  serverId: string,
  viewerId: string,
  command: ModerationRequest,
) {
  if (currentMember()?.userId !== viewerId)
    throw new ApiError("ACCOUNT_UNAVAILABLE", 0);
  const {
    action,
    userId,
    reason,
    durationSeconds,
    expectedTimeoutUntil,
    expectedBannedAt,
  } = command;
  return request(moderationEndpoints[action], z.undefined(), {
    params: { server_id: serverId, user_id: userId },
    body: {
      expected_user_id: viewerId,
      request_id: crypto.randomUUID(),
      reason,
      duration_seconds: durationSeconds,
      expected_timeout_until: expectedTimeoutUntil,
      expected_banned_at: expectedBannedAt,
    },
  }).catch((error: unknown) => {
    if (currentMember()?.userId !== viewerId) throw error;
    return handleMemberError(error);
  });
}
