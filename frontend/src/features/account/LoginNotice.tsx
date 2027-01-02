import { useDisplay } from "../../shared/display/language";
import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { leaveRoomFirst, useAccount } from "./account";

const messages: Record<string, string> = {
  LOGIN_FAILED: "로그인하지 못했어요. 다시 시도해 주세요.",
  EMAIL_TAKEN:
    "이미 가입한 이메일이에요. 처음 가입한 방법(이메일 또는 Google)으로 로그인해 주세요.",
  LEAVE_ROOM_FIRST: leaveRoomFirst,
  SIGNUP_EXPIRED:
    "이 가입 정보는 더 쓸 수 없어요. 방금 가입했다면 로그인해 보고, 안 되면 처음부터 다시 시작해 주세요.",
};

/** 로그인에 실패한 이유나 비밀번호를 바꾼 결과를 한 번 보여 주고 주소에서는 지운다. */
export function LoginNotice() {
  const { t } = useDisplay();
  const navigate = useNavigate();
  const { pathname, search, state } = useLocation();
  const expired = useAccount((s) => s.status === "guest" && s.expired);
  const reason = new URLSearchParams(search).get("error");
  const [code] = useState<unknown>(reason ?? state?.loginError);
  useEffect(() => {
    if (reason !== null) void navigate(pathname, { replace: true, state });
  }, [reason, navigate, pathname, state]);
  if (state?.passwordChanged)
    return (
      <p role="status">
        {t("비밀번호를 바꿨어요. 새 비밀번호로 로그인해 주세요.")}
      </p>
    );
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
      {t(message)}
    </p>
  ) : null;
}
