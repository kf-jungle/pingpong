import { z } from "zod";
import { ApiError } from "../../shared/api/client";
import {
  listRoleSettings,
  memberLabel,
  memberPathId,
} from "../moderation/memberApi";
import { request } from "./serverApi";

const rule = z
  .strictObject({
    action: z.enum(["read", "write"]),
    audience: z.enum(["admin", "everyone", "role", "user"]),
    target_id: memberPathId.nullable(),
    allowed: z.boolean(),
  })
  .refine(
    (r) =>
      (r.audience === "role" || r.audience === "user") ===
      (r.target_id !== null),
  )
  .transform(({ action, audience, target_id, allowed }) => ({
    action,
    target: target_id === null ? audience : audience + ":" + target_id,
    allowed,
  }));

export type PermissionSettings = {
  privateChannel: boolean;
  configured: boolean;
  rules: z.output<typeof rule>[];
};

function response(channelId: string) {
  return z
    .strictObject({
      channel_id: z.literal(channelId),
      version: z.string().regex(/^[0-9a-f]{64}$/),
      is_private: z.boolean(),
      configured: z.boolean(),
      rules: z.array(rule),
    })
    .refine(
      ({ configured, is_private, rules }) =>
        (configured || (!is_private && rules.length === 0)) &&
        (!is_private ||
          !rules.some((r) => r.target === "everyone" && r.allowed)) &&
        new Set(rules.map((r) => r.action + ":" + r.target)).size ===
          rules.length,
    )
    .transform(({ version, is_private, configured, rules }) => ({
      version,
      settings: { privateChannel: is_private, configured, rules },
    }));
}

export async function loadPermissions(
  serverId: string,
  channelId: string,
  userId: string,
  signal: AbortSignal,
) {
  // 비활성·접근 거부 시 역할과 회원 명단을 추가 요청하지 않는다.
  const current = await request("R065", response(channelId), {
    params: { channel_id: channelId },
    signal,
  });
  const { members, roles } = await listRoleSettings(serverId, signal);
  if (!members.some((m) => m.userId === userId && m.role === "owner"))
    throw new ApiError("FORBIDDEN", 403);
  const targets = [
    { id: "admin", name: "관리자", kind: "기본 역할" },
    { id: "everyone", name: "모두", kind: "서버 멤버" },
    ...roles.map((r) => ({
      id: "role:" + r.roleId,
      name: r.name,
      kind: "역할",
    })),
    ...members
      .filter((m) => m.role !== "owner")
      .map((m) => ({
        id: "user:" + m.userId,
        name: memberLabel(m),
        kind: "개인",
      })),
  ];
  // 소유자 본인에게는 예외가 적용되지 않지만 이미 저장된 해당 규칙도 전체 교체 시 보존한다.
  const ids = new Set(targets.map((t) => t.id));
  ids.add("user:" + userId);
  if (current.settings.rules.some((r) => !ids.has(r.target)))
    throw new ApiError("INVALID_RESPONSE", 200);
  return { ...current, targets };
}

export function sameSettings(a: PermissionSettings, b: PermissionSettings) {
  if (
    a.privateChannel !== b.privateChannel ||
    a.configured !== b.configured ||
    a.rules.length !== b.rules.length
  )
    return false;
  const rules = new Map(
    a.rules.map((r) => [r.action + ":" + r.target, r.allowed]),
  );
  return b.rules.every(
    (r) => rules.get(r.action + ":" + r.target) === r.allowed,
  );
}

export function savePermissions(
  channelId: string,
  version: string,
  next: PermissionSettings,
  reset: boolean,
) {
  const body = reset
    ? { operation: "reset", version }
    : {
        operation: "replace",
        version,
        is_private: next.privateChannel,
        rules: next.rules.map(({ target, action, allowed }) => {
          const sep = target.indexOf(":");
          return {
            action,
            allowed,
            audience: sep < 0 ? target : target.slice(0, sep),
            target_id: sep < 0 ? null : target.slice(sep + 1),
          };
        }),
      };
  return request(
    "R066",
    response(channelId).refine((data) => sameSettings(next, data.settings)),
    { params: { channel_id: channelId }, body },
  );
}
