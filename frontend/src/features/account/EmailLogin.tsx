import { useDisplay } from "../../shared/display/language";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { useMutation } from "@tanstack/react-query";
import { ApiError } from "../../shared/api/client";
import { entryOutcomeUnknown } from "../room/roomApi";
import { accountError, checkAccount, setMember } from "./account";
import { postLogin } from "./accountApi";
import { emailError } from "./accountRules";
import { EmailField } from "./EmailField";
import { PasswordField } from "./PasswordField";
import { forgetSignupPassword, useSignup } from "./signupDraft";

export function EmailLogin() {
  const { t } = useDisplay();
  const email = useSignup((s) => s.email);
  const [password, setPassword] = useState("");
  const [invalid, setInvalid] = useState({ email: "", password: "" });
  // 가입을 그만두거나 가입 시간이 지나면 이 화면으로 돌아온다.
  useEffect(() => forgetSignupPassword(), []);
  const login = useMutation({
    mutationFn: async () => {
      try {
        return await postLogin(email.trim(), password);
      } catch (error) {
        // 응답만 잃었다면 이미 로그인됐을 수 있다. 회원이면 화면이 바로 넘어간다.
        if (entryOutcomeUnknown(error)) await checkAccount();
        throw error;
      }
    },
    networkMode: "always",
    // 회원이 되면 로그인 화면이 보던 초대나 홈으로 보낸다.
    onSuccess: setMember,
  });
  const code = login.error instanceof ApiError ? login.error.code : "";
  const changed = () => {
    setInvalid({ email: "", password: "" });
    login.reset();
  };
  return (
    <form
      className="pp-stack"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        const wrong = {
          email: emailError(email.trim()),
          password: password ? "" : "비밀번호를 입력해 주세요.",
        };
        setInvalid(wrong);
        if (!wrong.email && !wrong.password && !login.isPending) login.mutate();
      }}
    >
      <EmailField value={email} error={invalid.email} onChange={changed} />
      <PasswordField
        label={t("비밀번호")}
        value={password}
        error={invalid.password}
        onChange={(value) => {
          setPassword(value);
          changed();
        }}
      />
      {login.isError && (
        <p className="entry-error" role="alert">
          {code === "PASSWORD_RESET_REQUIRED" ? (
            <>
              {t(
                "비밀번호를 5번 틀려 로그인을 잠갔어요. 비밀번호 찾기로 새 비밀번호를 정하면 다시 로그인할 수 있어요.",
              )}{" "}
              <Link className="pp-link" to="/screens/password">
                {t("비밀번호 찾기로 이동")}
              </Link>
            </>
          ) : code === "LOGIN_FAILED" ? (
            t("이메일 또는 비밀번호가 맞지 않아요.")
          ) : (
            t(
              accountError(
                login.error,
                "로그인하지 못했어요. 연결을 확인하고 다시 시도해 주세요.",
              ),
            )
          )}
        </p>
      )}
      <button
        className="btn pri big blk"
        type="submit"
        disabled={login.isPending}
      >
        {login.isPending ? t("로그인하는 중…") : t("로그인")}
      </button>
      <p className="row sm">
        <Link className="pp-link" to="/screens/login-code">
          {t("이메일로 가입")}
        </Link>
        <Link className="pp-link" to="/screens/password">
          {t("비밀번호 찾기")}
        </Link>
      </p>
    </form>
  );
}
