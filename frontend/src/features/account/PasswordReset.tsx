import { useDisplay } from "../../shared/display/language";
import { useState } from "react";
import { useNavigate } from "react-router";
import { useMutation } from "@tanstack/react-query";
import { ApiError } from "../../shared/api/client";
import { accountError, currentMember, setGuest } from "./account";
import { postPasswordReset } from "./accountApi";
import { passwordError } from "./accountRules";
import { CodeField, EmailCode } from "./EmailCode";
import { forgetMember } from "./logout";
import { PasswordField } from "./PasswordField";

function ResetForm({ email }: { email: string }) {
  const { t } = useDisplay();
  const navigate = useNavigate();
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [invalid, setInvalid] = useState({ code: "", password: "" });
  const reset = useMutation({
    mutationFn: () => postPasswordReset({ email, code, password }),
    networkMode: "always",
    onSuccess() {
      // 게스트가 보던 초대는 새 비밀번호로 로그인한 뒤 이어서 쓴다.
      if (currentMember()) forgetMember();
      else setGuest();
      void navigate("/screens/login", {
        replace: true,
        state: { passwordChanged: true },
      });
    },
    onError(error) {
      if (!(error instanceof ApiError)) return;
      if (error.code === "CODE_INVALID")
        setInvalid({ code: accountError(error), password: "" });
      if (error.code === "PASSWORD_NOT_ALLOWED")
        setInvalid({ code: "", password: accountError(error) });
    },
  });
  const changed = () => {
    setInvalid({ code: "", password: "" });
    reset.reset();
  };
  return (
    <form
      className="pp-stack"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        const wrong = {
          code:
            code.length === 6 ? "" : "메일로 받은 숫자 6자리를 입력해 주세요.",
          password: passwordError(password),
        };
        setInvalid(wrong);
        if (!wrong.code && !wrong.password && !reset.isPending) reset.mutate();
      }}
    >
      <CodeField
        value={code}
        error={invalid.code}
        onChange={(value) => {
          setCode(value);
          changed();
        }}
      />
      <PasswordField
        label={t("새 비밀번호")}
        account={email}
        isNew
        value={password}
        error={invalid.password}
        onChange={(value) => {
          setPassword(value);
          changed();
        }}
      />
      {reset.isError && !invalid.code && !invalid.password && (
        <p className="entry-error" role="alert">
          {t(
            accountError(
              reset.error,
              "비밀번호가 바뀌었는지 확인하지 못했어요. 새 비밀번호로 로그인해 보고, 안 되면 인증번호를 다시 받아 주세요.",
            ),
          )}
        </p>
      )}
      <button
        className="btn pri big blk"
        type="submit"
        disabled={reset.isPending}
      >
        {reset.isPending ? t("바꾸는 중…") : t("비밀번호 바꾸기")}
      </button>
    </form>
  );
}

export function PasswordReset() {
  const { t } = useDisplay();
  // 다른 계정의 비밀번호를 바꾸고 지금 로그인한 계정을 정리하는 일이 없게 이메일을 고정한다.
  const [account] = useState(() => currentMember()?.email);
  return (
    <EmailCode
      purpose="password_reset"
      account={account}
      intro={
        <p className="mut">
          {t(
            "메일로 받은 인증번호로 새 비밀번호를 정해요. 비밀번호를 바꾸면 모든 기기에서 로그아웃되고 참여 중인 방에서도 나가요.",
          )}
        </p>
      }
      sentNotice={t(
        "메일이 오지 않으면 스팸함과 이메일 주소를 확인해 주세요. 가입하지 않은 이메일에는 메일을 보내지 않아요.",
      )}
    >
      {(email) => <ResetForm email={email} />}
    </EmailCode>
  );
}
