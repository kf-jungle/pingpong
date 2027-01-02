import { useDisplay } from "../../shared/display/language";
import { useState, type ReactNode } from "react";
import { Navigate, useLocation, useNavigate } from "react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ApiError } from "../../shared/api/client";
import { nameLengthError, nicknameLimit } from "../room/roomApi";
import { RoomAvatar } from "../room/RoomAvatar";
import {
  accountError,
  checkAccount,
  currentMember,
  setMember,
} from "./account";
import { fetchSignup, postSignup } from "./accountApi";
import { accountNotice, emailAccountNotice } from "./accountNotice";
import { ConsentNotice } from "./ConsentNotice";
import { LanguageSelects } from "./LanguageSelects";
import { PasswordField } from "./PasswordField";
import { passwordError } from "./accountRules";
import { forgetSignupPassword, useSignup } from "./signupDraft";

const steps = ["프로필", "언어와 동의"];

function SignupPage({
  step,
  title,
  children,
}: {
  step: number;
  title: string;
  children: ReactNode;
}) {
  const { t: tr } = useDisplay();
  return (
    <div className="gt gt-c stp entry-consent">
      <section className="gt-l t-b">
        <p className="brand">
          <img className="pp-lockup" src="/wordmark.svg" alt="PingPong" />
        </p>
        <div className="x-gp">
          <ol
            className="gt-steps"
            aria-label={tr("{0}단계 중 {1}단계", steps.length, step)}
          >
            {steps.map((name, i) => (
              <li
                key={name}
                className={
                  i + 1 === step ? "on" : i + 1 < step ? "done" : undefined
                }
              >
                <i>{i + 1}</i>
                <span>{name}</span>
              </li>
            ))}
          </ol>
        </div>
      </section>
      <section className="gt-r t-m">
        <div className="gt-in">
          <header>
            <h1>{tr(title)}</h1>
          </header>
          {children}
        </div>
      </section>
    </div>
  );
}

function BackToLogin({ error }: { error?: string }) {
  return <Navigate to="/screens/login" replace state={{ loginError: error }} />;
}

export function SignupProfile() {
  const { t } = useDisplay();
  const navigate = useNavigate();
  const { state } = useLocation();
  // 이미 가입했다면 로그인 화면이 복귀할 곳으로 보낸다.
  const [joined] = useState(() => !!currentMember());
  const { nickname, password } = useSignup();
  const [error, setError] = useState(
    state?.nicknameTaken
      ? accountError(new ApiError("NICKNAME_TAKEN", 409))
      : "",
  );
  const [weak, setWeak] = useState(
    state?.passwordRejected
      ? accountError(new ApiError("PASSWORD_NOT_ALLOWED", 422))
      : "",
  );
  const signup = useQuery({
    queryKey: ["account", "signup"],
    queryFn: () => fetchSignup(),
    enabled: !joined,
    networkMode: "always",
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  if (joined) return <BackToLogin />;
  if (signup.error instanceof ApiError && signup.error.status === 401)
    return <BackToLogin error="SIGNUP_EXPIRED" />;
  return (
    <SignupPage step={1} title={t("친구에게 보일 모습")}>
      {signup.isPending ? (
        <p role="status">{t("가입 정보를 확인하고 있어요.")}</p>
      ) : signup.isError ? (
        <>
          <p role="alert">
            {t("가입 정보를 확인하지 못했어요. 다시 시도해 주세요.")}
          </p>
          <button
            type="button"
            className="btn big blk"
            disabled={signup.isFetching}
            onClick={() => void signup.refetch()}
          >
            {t("다시 시도")}
          </button>
        </>
      ) : (
        <form
          className="pp-stack"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            const wrong = nickname.trim()
              ? nameLengthError(nickname, nicknameLimit)
              : "닉네임을 입력해 주세요.";
            const { signupId, passwordRequired } = signup.data;
            const badPassword = passwordRequired ? passwordError(password) : "";
            setError(wrong);
            setWeak(badPassword);
            if (wrong || badPassword) return;
            useSignup.setState({ signupId, passwordRequired });
            void navigate("/screens/consent");
          }}
        >
          <p className="mut">
            {signup.data.email} {t("계정으로 가입해요.")}
          </p>
          <div className="row g24">
            <RoomAvatar nickname={nickname} />
            <p className="hint">
              {t(
                "사진 대신 닉네임의 첫 글자를 기본 이미지로 보여 줘요. 사진 올리기는 준비 중이에요.",
              )}
            </p>
          </div>
          <label className="fld">
            <span className="lb">{t("닉네임")}</span>
            <input
              className="rev-input"
              name="nickname"
              autoComplete="nickname"
              required
              value={nickname}
              aria-invalid={!!error}
              aria-describedby={error ? "signup-nickname-error" : undefined}
              onChange={(event) => {
                useSignup.setState({ nickname: event.currentTarget.value });
                setError("");
              }}
            />
          </label>
          {error && (
            <p className="entry-error" role="alert" id="signup-nickname-error">
              {t(error)}
            </p>
          )}
          <p className="hint">
            {t(
              "같은 이름이 있어도 뒤에 붙는 번호로 구분해요. 번호는 가입할 때 정해져요.",
            )}
          </p>
          {signup.data.passwordRequired && (
            <PasswordField
              label={t("비밀번호")}
              account={signup.data.email}
              isNew
              value={password}
              error={weak}
              onChange={(password) => {
                useSignup.setState({ password });
                setWeak("");
              }}
            />
          )}
          <div className="gt-f">
            <button className="btn pri big" type="submit">
              {t("다음")}
            </button>
          </div>
        </form>
      )}
    </SignupPage>
  );
}

export function SignupConsent() {
  const { t } = useDisplay();
  const navigate = useNavigate();
  // 가입에 성공하면 회원이 되지만 홈으로 넘어갈 때까지는 이 화면을 유지한다.
  const [joined] = useState(() => !!currentMember());
  const draft = useSignup();
  // 가입에 성공하면 비밀번호를 바로 지우므로 화면을 열 때만 확인한다.
  const [ready] = useState(
    !!draft.signupId &&
      !!draft.nickname.trim() &&
      (!draft.passwordRequired || !!draft.password),
  );
  const notice = draft.passwordRequired ? emailAccountNotice : accountNotice;
  const consents = [
    ["terms", "서비스 이용약관", notice.terms],
    ["ai", "음성 사용 및 AI 통역 처리", notice.ai],
  ] as const;
  const [accepted, setAccepted] = useState({ terms: false, ai: false });
  const [autoVoice, setAutoVoice] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const missing = consents.filter(([key]) => !accepted[key]);
  const signup = useMutation({
    mutationFn: async () => {
      try {
        return await postSignup({
          ...draft,
          autoVoice,
          nickname: draft.nickname.trim(),
        });
      } catch (error) {
        // 앞선 가입 응답만 잃었다면 이미 회원이다. 로그인 화면으로 보내기 전에 확인한다.
        if (error instanceof ApiError && error.status === 401)
          await checkAccount();
        throw error;
      }
    },
    networkMode: "always",
    onSuccess(member) {
      setMember(member);
      void navigate("/screens/home", { replace: true });
      forgetSignupPassword();
    },
    onError(error) {
      if (!(error instanceof ApiError)) return;
      if (error.code === "NICKNAME_TAKEN")
        void navigate("/screens/profile-setup", {
          replace: true,
          state: { nicknameTaken: true },
        });
      else if (error.code === "PASSWORD_NOT_ALLOWED")
        void navigate("/screens/profile-setup", {
          replace: true,
          state: { passwordRejected: true },
        });
      else if (
        error.status === 401 ||
        error.code === "EMAIL_TAKEN" ||
        error.code === "LEAVE_ROOM_FIRST"
      )
        void navigate("/screens/login", {
          replace: true,
          state: {
            loginError: error.status === 401 ? "SIGNUP_EXPIRED" : error.code,
          },
        });
    },
  });
  if (joined) return <BackToLogin />;
  if (!ready) return <Navigate to="/screens/profile-setup" replace />;
  return (
    <SignupPage step={2} title={t("말할 언어와 들을 언어")}>
      <form
        className="pp-stack"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          setAttempted(true);
          // 상태가 화면에 반영되기 전의 두 번째 클릭은 버튼 비활성화가 막는다.
          if (!missing.length && !signup.isPending) signup.mutate();
        }}
      >
        <LanguageSelects
          values={draft}
          onChange={(change) => useSignup.setState(change)}
        />
        {consents.map(([key, title, paragraphs]) => (
          <div key={key} className="row consent-row">
            <label className="pp-check grow">
              <input
                type="checkbox"
                required
                checked={accepted[key]}
                aria-invalid={attempted && !accepted[key]}
                onChange={(event) =>
                  setAccepted({
                    ...accepted,
                    [key]: event.currentTarget.checked,
                  })
                }
              />
              <span>
                {t(title)} <span className="mut">{t("(필수)")}</span>
              </span>
            </label>
            <ConsentNotice
              title={t(title)}
              paragraphs={paragraphs}
              version={notice.version}
            />
          </div>
        ))}
        <div className="row consent-row">
          <label className="pp-check grow">
            <input
              type="checkbox"
              checked={autoVoice}
              disabled={signup.isPending}
              onChange={(event) => setAutoVoice(event.currentTarget.checked)}
              aria-describedby="signup-auto-voice"
            />
            <span>
              {t("내 목소리로 통역하기")}{" "}
              <span className="mut">{t("(선택)")}</span>
            </span>
          </label>
        </div>
        <p className="mut sm" id="signup-auto-voice">
          {t(
            "첫 통화에서 내 말소리 3초를 녹음해요. 원본은 삭제하고 목소리 특징만 계정에 저장해 다음 통화에도 사용해요. 설정에서 끄거나 삭제할 수 있어요.",
          )}
        </p>
        {attempted && missing.length > 0 && (
          <p role="alert" className="entry-error">
            {missing.map(([, title]) => title).join(", ")}{" "}
            {t("항목에 동의해 주세요.")}
          </p>
        )}
        {signup.isError && (
          <p role="alert" className="entry-error">
            {signup.error instanceof ApiError && signup.error.status < 500
              ? t(accountError(signup.error))
              : t(
                  "가입 결과를 확인하지 못했어요. 다시 시도해도 계정은 하나만 만들어져요.",
                )}
          </p>
        )}
        <div className="gt-f">
          <button
            className="btn qui"
            type="button"
            disabled={signup.isPending}
            onClick={() => void navigate("/screens/profile-setup")}
          >
            {t("뒤로")}
          </button>
          <button
            className="btn pri big"
            type="submit"
            disabled={signup.isPending}
          >
            {signup.isPending ? t("가입하는 중…") : t("가입하기")}
          </button>
        </div>
      </form>
    </SignupPage>
  );
}
