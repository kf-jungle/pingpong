import { z } from "zod";
import { ApiError, createApi } from "../../shared/api/client";
import { sessionFetch } from "../../shared/api/session";
import { noteLoginRequired } from "../account/account";

// 점 경로는 URL 생성 시 상위 경로로 해석될 수 있다.
export const memberPathId = z.string().regex(/^(?!\.{1,2}$)[^\s/\\]+$/);
const customId = memberPathId.refine(
  (id) => !["admin", "owner", "member"].includes(id),
);
const member = z
  .object({
    user_id: memberPathId,
    nickname: z.string().regex(/\S/),
    account_nickname: z.string().regex(/\S/).optional(),
    tag: z.string().regex(/^\d{4}$/),
    can_delete_messages: z.boolean().optional(),
    role_ids: z
      .array(customId)
      .refine((ids) => new Set(ids).size === ids.length)
      .optional(),
    role: z.enum(["owner", "admin", "member"]),
    status: z.string().optional(),
  })
  .transform(
    ({
      user_id,
      role_ids,
      can_delete_messages,
      account_nickname,
      ...rest
    }) => ({
      userId: user_id,
      roleIds: role_ids,
      canDeleteMessages: can_delete_messages,
      // 이전 서버의 응답에는 서버별 닉네임이 없어 두 이름이 같다.
      accountNickname: account_nickname ?? rest.nickname,
      ...rest,
    }),
  );

/** nickname은 이 서버에서 보일 이름, accountNickname은 기본 닉네임이다. */
export type MemberName = {
  nickname: string;
  accountNickname: string;
  tag: string;
};
/** 서버 닉네임은 겹칠 수 있다. 누구인지 구별하는 기본 닉네임과 번호를 이름 옆에 붙인다. */
export function accountTag({ nickname, accountNickname, tag }: MemberName) {
  return (nickname === accountNickname ? "" : accountNickname) + "#" + tag;
}
export function memberLabel(member: MemberName) {
  const account = accountTag(member);
  return member.nickname === member.accountNickname
    ? member.nickname + account
    : member.nickname + " (" + account + ")";
}
export function matchesName(member: MemberName, keyword: string) {
  return [member.nickname, member.accountNickname].some((name) =>
    (name + "#" + member.tag).toLowerCase().includes(keyword.toLowerCase()),
  );
}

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
    }),
  );
export type Role = z.output<typeof role>;
export type RoleDetails = Omit<Role, "position" | "roleId">;

export async function listRoleSettings(serverId: string, signal: AbortSignal) {
  const members = await listMembers(serverId, signal);
  const { roles } = await request(
    "R073",
    z.object({ server_id: z.literal(serverId), roles: z.array(role) }),
    { params: { server_id: serverId }, signal },
  ).catch(handleMemberError);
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
