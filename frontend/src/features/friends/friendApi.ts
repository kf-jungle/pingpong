import { z } from "zod";
import { friendDraft } from "../account/returnPath";
import { ApiError, createApi } from "../../shared/api/client";
import { sessionFetch } from "../../shared/api/session";

const api = createApi((path, init) =>
  sessionFetch(path, { ...init, cache: "no-store" }),
);
// 받은 ID를 다시 경로에 넣으므로 점 경로와 구분자를 받지 않는다.
const id = z.string().regex(/^(?!\.{1,2}$)[^\s/\\]+$/);
export const user = z
  .object({
    user_id: id,
    nickname: friendDraft.shape.nickname,
    tag: z.string().regex(/^\d{4}$/),
    avatar_url: z.string().nullable(),
    status: z.string().optional(),
  })
  .transform(({ user_id, nickname, tag, status }) => ({
    userId: user_id,
    nickname,
    tag,
    status,
  }));
export type Friend = z.infer<typeof user>;
const request = z
  .object({
    request_id: id,
    from_user: user,
    to_user: user,
    created_at: z.iso.datetime(),
  })
  .transform(({ request_id, from_user, to_user }) => ({
    requestId: request_id,
    fromUser: from_user,
    toUser: to_user,
  }));

export function listFriends(signal: AbortSignal) {
  return api("R102", z.object({ items: z.array(user) }), { signal });
}
export function listRequests(signal: AbortSignal) {
  return api(
    "R099",
    z.object({ received: z.array(request), sent: z.array(request) }),
    { signal },
  );
}
export async function sendRequest(nickname: string, tag: string) {
  const result = await api("R098", z.union([request, user]), {
    body: { nickname, tag },
  });
  return "requestId" in result
    ? "친구 요청이 수락을 기다리고 있어요."
    : "서로 요청해서 친구가 됐어요.";
}
export async function answerRequest(requestId: string, accept: boolean) {
  const params = { request_id: requestId };
  if (accept) {
    await api("R100", user, { params });
    return "친구 요청을 수락했어요.";
  }
  await api("R101", z.undefined(), { params });
  return "친구 요청을 거절했어요.";
}
export async function removeFriend(userId: string) {
  await api("R103", z.undefined(), { params: { user_id: userId } });
  return "친구를 삭제했어요.";
}

export function friendError(error: unknown) {
  if (error instanceof ApiError) {
    switch (error.code) {
      case "USER_NOT_FOUND":
        return "닉네임과 식별번호가 일치하는 회원이 없어요.";
      case "ALREADY_FRIENDS":
        return "이미 친구예요.";
      case "NOT_FOUND":
        return "이미 처리됐거나 삭제된 항목이에요.";
      case "CANNOT_MESSAGE":
        return "이 사용자에게 친구 요청을 보낼 수 없어요.";
      case "INVALID_REQUEST":
        return "닉네임과 네 자리 식별번호를 확인해 주세요.";
      case "INVALID_RESPONSE":
        return "응답을 확인할 수 없어요. 목록을 다시 확인해 주세요.";
    }
  }
  return "연결을 확인하고 목록을 새로고침해 주세요.";
}
