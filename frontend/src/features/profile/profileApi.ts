import { z } from "zod";
import { ApiError } from "../../shared/api/client";
import { accountError } from "../account/account";
import { request } from "../channel/serverApi";
import { memberPathId } from "../moderation/memberApi";

export const bioLimit = 190;
export const statusMessageLimit = 60;

const profile = z
  .object({
    user_id: memberPathId,
    nickname: z.string().regex(/\S/),
    account_nickname: z.string().regex(/\S/),
    tag: z.string().regex(/^\d{4}$/),
    bio: z.string().nullable(),
    status_message: z.string().nullable(),
  })
  .transform((v) => ({
    userId: v.user_id,
    nickname: v.nickname,
    accountNickname: v.account_nickname,
    tag: v.tag,
    bio: v.bio,
    statusMessage: v.status_message,
  }));

/** 서버 안에서는 serverId를 넣어 그 서버에서 보일 이름과 소개를 받는다. */
export function getProfile(
  userId: string,
  serverId: string | undefined,
  signal: AbortSignal,
) {
  return request(
    "R011",
    profile.refine((p) => p.userId === userId),
    {
      params: { user_id: userId },
      query: serverId ? { server_id: serverId } : undefined,
      signal,
    },
  );
}

// null은 직접 정하지 않아 기본 프로필을 쓴다는 뜻이다.
const serverProfile = (serverId: string) =>
  z.object({
    server_id: z.literal(serverId),
    nickname: z.string().nullable(),
    bio: z.string().nullable(),
  });

export function getServerProfile(serverId: string, signal: AbortSignal) {
  return request("R150", serverProfile(serverId), {
    params: { server_id: serverId },
    signal,
  });
}

/** 없는 항목은 그대로 두고 빈 문자열은 지운다. userId는 이 화면을 연 회원이다. */
export function saveServerProfile(
  serverId: string,
  userId: string,
  change: { nickname?: string; bio?: string },
) {
  return request("R012", serverProfile(serverId), {
    params: { server_id: serverId },
    body: { ...change, expected_user_id: userId },
  });
}

export function serverProfileError(error: unknown, fallback?: string) {
  return error instanceof ApiError && error.code === "FORBIDDEN"
    ? "이 서버의 멤버가 아니거나 로그인한 계정이 바뀌었어요. 새로고침해 주세요."
    : accountError(error, fallback);
}
