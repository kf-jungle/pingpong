import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { useAccount } from "./account";

const messages: Record<string, string> = {
  LOGIN_FAILED: "로그인하지 못했어요. 다시 시도해 주세요.",
  EMAIL_TAKEN:
    "같은 이메일로 만든 다른 계정이 있어요. 다른 Google 계정으로 로그인해 주세요.",
  LEAVE_ROOM_FIRST:
    "이 브라우저가 방에 참여 중이에요. 기존 방으로 돌아가 나온 뒤 다시 로그인해 주세요.",
  SIGNUP_EXPIRED:
    "이 가입 정보는 더 쓸 수 없어요. 시간이 지났거나 다른 탭에서 새로 시작했을 수 있어요. Google 로그인부터 다시 시작해 주세요.",
};

/** 로그인에 실패한 이유를 한 번 보여 주고 주소에서는 지운다. */
export function LoginNotice() {
  const navigate = useNavigate();
  const { pathname, search, state } = useLocation();
  const expired = useAccount((s) => s.status === "guest" && s.expired);
  const reason = new URLSearchParams(search).get("error");
  const [code] = useState<unknown>(reason ?? state?.loginError);
  useEffect(() => {
    if (reason !== null) void navigate(pathname, { replace: true, state });
  }, [reason, navigate, pathname, state]);
  const message =
    typeof code === "string"
      ? Object.hasOwn(messages, code)
        ? messages[code]
        : messages.LOGIN_FAILED
      : expired
        ? "로그인이 풀렸어요. 다시 로그인해 주세요."
        : "";
  return message ? (
    <p className="entry-error" role="alert">
      {message}
    </p>
  ) : null;
}
