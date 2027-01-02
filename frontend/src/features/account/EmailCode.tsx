import { useDisplay } from "../../shared/display/language";
import { useEffect, useId, useState, type ReactNode } from "react";
import { useMutation } from "@tanstack/react-query";
import { ApiError } from "../../shared/api/client";
import { accountError } from "./account";
import { postEmailCode } from "./accountApi";
import { emailError } from "./accountRules";
import { EmailField } from "./EmailField";
import { useSignup } from "./signupDraft";

// 서버는 같은 이메일의 인증번호를 1분에 한 번만 보낸다.
const resendAfter = 60_000;

export function CodeField({
  value,
  error,
  onChange,
}: {
  value: string;
  error: string;
  onChange: (value: string) => void;
}) {
  const { t } = useDisplay();
  const id = useId();
  return (
    <div className="fld">
      <label className="lb" htmlFor={id}>
        {t("인증번호 6자리")}
      </label>
      <input
        id={id}
        className="rev-input"
        name="code"
        inputMode="numeric"
        autoComplete="one-time-code"
        autoFocus
        required
        value={value}
        aria-invalid={!!error}
        aria-describedby={error ? id + "-error" : undefined}
        onChange={(event) =>
          onChange(event.currentTarget.value.replace(/\D/g, "").slice(0, 6))
        }
      />
      {error && (
        <p className="entry-error" role="alert" id={id + "-error"}>
          {t(error)}
        </p>
      )}
    </div>
  );
}

/** 이메일을 확인하는 두 단계. 번호를 받은 뒤 보여 줄 폼만 화면마다 다르다. */
export function EmailCode({
  purpose,
  account,
  intro,
  sentNotice,
  children,
}: {
  purpose: "signup" | "password_reset";
  /** 로그인한 회원은 자기 이메일로만 받는다. */
  account?: string | null;
  intro: ReactNode;
  /** 가입한 이메일인지 드러내지 않도록 어느 쪽이든 맞는 말로 쓴다. */
  sentNotice: string;
  children: (email: string) => ReactNode;
}) {
  const { t, locale } = useDisplay();
  const typed = useSignup((s) => s.email);
  const email = account ?? typed.trim();
  const [invalid, setInvalid] = useState("");
  const [sent, setSent] = useState<{ until: Date | null } | null>(null);
  const [waitingSince, setWaitingSince] = useState(0);
  useEffect(() => {
    if (!waitingSince) return;
    const timer = setTimeout(() => setWaitingSince(0), resendAfter);
    return () => clearTimeout(timer);
  }, [waitingSince]);
  const send = useMutation({
    mutationFn: () => postEmailCode(email, purpose),
    networkMode: "always",
    onSuccess(until) {
      setSent({ until });
      setWaitingSince(Date.now());
    },
  });
  const rejected = send.error instanceof ApiError ? send.error.code : "";
  const failure = send.isError && (
    <p className="entry-error" role="alert">
      {rejected === "INVALID_REQUEST"
        ? t("이메일 주소를 확인해 주세요.")
        : rejected === "TOO_MANY_REQUESTS"
          ? t(
              "인증번호를 너무 자주 요청했어요. 1분 뒤에 다시 받아 주세요. 계속 안 되면 내일 다시 시도해 주세요.",
            )
          : t(
              accountError(
                send.error,
                "인증번호를 요청하지 못했어요. 연결을 확인하고 다시 시도해 주세요.",
              ),
            )}
    </p>
  );
  if (!sent)
    return (
      <form
        className="pp-stack"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          const wrong = emailError(email);
          setInvalid(wrong);
          if (!wrong && !send.isPending) send.mutate();
        }}
      >
        {intro}
        <EmailField
          value={account ?? typed}
          readOnly={!!account}
          error={invalid}
          onChange={() => {
            setInvalid("");
            send.reset();
          }}
        />
        {failure}
        <button
          className="btn pri big blk"
          type="submit"
          disabled={send.isPending}
        >
          {send.isPending ? t("요청하는 중…") : t("인증번호 받기")}
        </button>
        {/* 응답을 잃었거나 새로고침한 뒤에는 이미 받은 번호가 있을 수 있다. */}
        {send.isError && rejected !== "INVALID_REQUEST" && (
          <button
            className="btn qui"
            type="button"
            onClick={() => {
              send.reset();
              setSent({ until: null });
            }}
          >
            {t("받은 인증번호 입력하기")}
          </button>
        )}
      </form>
    );
  return (
    <div className="pp-stack">
      <p role="status">
        {email}
        {sent.until
          ? t(
              " 주소로 요청했어요. {0}까지 입력해 주세요.",
              sent.until.toLocaleTimeString(locale, {
                hour: "numeric",
                minute: "2-digit",
              }),
            )
          : " " + t("주소로 받은 인증번호를 입력해 주세요.")}
      </p>
      {children(email)}
      <p className="hint">{sentNotice}</p>
      {failure}
      <div className="gt-f">
        {!account && (
          <button
            className="btn qui"
            type="button"
            disabled={send.isPending}
            onClick={() => {
              send.reset();
              setSent(null);
            }}
          >
            {t("이메일 고치기")}
          </button>
        )}
        <button
          className="btn"
          type="button"
          disabled={send.isPending || !!waitingSince}
          onClick={() => send.mutate()}
        >
          {send.isPending
            ? t("요청하는 중…")
            : waitingSince
              ? t("1분 뒤 다시 받기")
              : t("인증번호 다시 받기")}
        </button>
      </div>
    </div>
  );
}
