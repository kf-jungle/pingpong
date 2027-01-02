import { useDisplay } from "../../shared/display/language";
import { useState } from "react";
import { useNavigate } from "react-router";
import { useMutation } from "@tanstack/react-query";
import { accountError } from "./account";
import { verifyEmailCode } from "./accountApi";
import { CodeField, EmailCode } from "./EmailCode";

function VerifyCode({ email }: { email: string }) {
  const { t } = useDisplay();
  const navigate = useNavigate();
  const [code, setCode] = useState("");
  const [invalid, setInvalid] = useState("");
  const verify = useMutation({
    mutationFn: () => verifyEmailCode(email, code),
    networkMode: "always",
    onSuccess: () => navigate("/screens/profile-setup"),
  });
  return (
    <form
      className="pp-stack"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        const wrong =
          code.length === 6 ? "" : "메일로 받은 숫자 6자리를 입력해 주세요.";
        setInvalid(wrong);
        if (!wrong && !verify.isPending) verify.mutate();
      }}
    >
      <CodeField
        value={code}
        error={
          invalid ||
          (verify.isError
            ? accountError(
                verify.error,
                "인증번호를 확인하지 못했어요. 연결을 확인하고 다시 시도해 주세요.",
              )
            : "")
        }
        onChange={(value) => {
          setCode(value);
          setInvalid("");
          verify.reset();
        }}
      />
      <button
        className="btn pri big blk"
        type="submit"
        disabled={verify.isPending}
      >
        {verify.isPending ? t("확인하는 중…") : t("확인")}
      </button>
    </form>
  );
}

export function EmailSignup() {
  const { t } = useDisplay();
  return (
    <EmailCode
      purpose="signup"
      intro={
        <p className="mut">
          {t("메일로 받은 인증번호를 확인한 뒤 비밀번호와 닉네임을 정해요.")}
        </p>
      }
      sentNotice={t(
        "메일이 오지 않으면 스팸함과 이메일 주소를 확인해 주세요. 이미 가입한 이메일에는 인증번호 대신 로그인 방법을 보내요.",
      )}
    >
      {(email) => <VerifyCode email={email} />}
    </EmailCode>
  );
}
