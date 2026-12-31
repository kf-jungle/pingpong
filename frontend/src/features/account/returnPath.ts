import { z } from "zod";
import { nicknameLimit } from "../room/roomApi";

const key = "pingpong:return";
// 가입 대기 시간과 같다. 한참 뒤의 로그인이 잊고 있던 초대로 이어지지 않게 한다.
const lifetime = 30 * 60 * 1000;
// 초대 화면과 친구 요청 화면만 허용한다. 저장소 값이 바뀌어도 다른 사이트로 이동하지 않는다.
const allowed = /^\/(?:i\/[A-Za-z0-9_-]+|\d{6})$/;
export const friendDraft = z.object({
  nickname: z
    .string()
    .trim()
    .min(1)
    .max(nicknameLimit)
    .refine((value) => !value.includes("\0")),
  tag: z.string().regex(/^\d{4}$/),
});
const saved = z.union([
  z.object({ path: z.string().regex(allowed), at: z.number() }),
  z.object({
    path: z.literal("/screens/friend-requests"),
    draft: friendDraft,
    at: z.number(),
  }),
]);

export function rememberFriendRequest(nickname: string, tag: string) {
  const result = friendDraft.safeParse({ nickname, tag });
  if (!result.success) return false;
  return remember({
    path: "/screens/friend-requests",
    draft: result.data,
    at: Date.now(),
  });
}

/** 숫자 코드로 연 화면은 주소에 코드가 없으므로 같은 초대의 링크 경로로 저장한다. */
export function rememberInvite(code: string) {
  const path = "/i/" + code;
  if (!allowed.test(path)) return;
  remember({ path, at: Date.now() });
}

function remember(value: z.infer<typeof saved>) {
  try {
    sessionStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    // 저장소가 막혀 있으면 로그인 뒤 홈에서 초대 코드를 다시 입력한다.
    return false;
  }
}

export function readReturnPath() {
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return null;
    const value = saved.safeParse(JSON.parse(raw));
    if (value.success) {
      const age = Date.now() - value.data.at;
      if (age >= 0 && age < lifetime) return value.data;
    }
  } catch {
    // 읽을 수 없는 복귀 정보도 다음 계정에 넘기지 않는다.
  }
  clearReturnPath();
  return null;
}

export function clearReturnPath() {
  try {
    sessionStorage.removeItem(key);
  } catch {
    // 저장소가 막혀 있으면 저장된 값도 없다.
    return;
  }
}
