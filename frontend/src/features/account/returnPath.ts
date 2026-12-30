import { z } from "zod";

const key = "pingpong:return";
// 가입 대기 시간과 같다. 한참 뒤의 로그인이 잊고 있던 초대로 이어지지 않게 한다.
const lifetime = 30 * 60 * 1000;
// 초대 화면만 허용한다. 저장소 값이 바뀌어도 다른 사이트로 이동하지 않는다.
const allowed = /^\/(?:i\/[A-Za-z0-9_-]+|\d{6})$/;
const saved = z.object({ path: z.string().regex(allowed), at: z.number() });

/** 숫자 코드로 연 화면은 주소에 코드가 없으므로 같은 초대의 링크 경로로 저장한다. */
export function rememberInvite(code: string) {
  const path = "/i/" + code;
  if (!allowed.test(path)) return;
  try {
    sessionStorage.setItem(key, JSON.stringify({ path, at: Date.now() }));
  } catch {
    // 저장소가 막혀 있으면 로그인 뒤 홈에서 초대 코드를 다시 입력한다.
    return;
  }
}

export function readReturnPath() {
  try {
    const value = saved.safeParse(
      JSON.parse(sessionStorage.getItem(key) ?? "null"),
    );
    return value.success && Date.now() - value.data.at < lifetime
      ? value.data.path
      : null;
  } catch {
    return null;
  }
}

export function clearReturnPath() {
  try {
    sessionStorage.removeItem(key);
  } catch {
    // 저장소가 막혀 있으면 저장된 값도 없다.
    return;
  }
}
