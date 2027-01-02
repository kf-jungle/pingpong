import { DisplaySelect } from "../shared/display/DisplayProvider";
import { useDisplay } from "../shared/display/language";
import { useEffect } from "react";
import { Link, Navigate, useLocation } from "react-router";
import { ServerCreateScreen } from "../features/channel/ServerCreateScreen";
import { useMember } from "../features/account/account";
import { EmailSignup } from "../features/account/EmailSignup";
import { MemberRedirect } from "../features/account/MemberRedirect";
import { PasswordReset } from "../features/account/PasswordReset";
import { SignupConsent, SignupProfile } from "../features/account/Signup";
import { LoginScreen } from "../features/onboarding/LoginScreen";
import { useSession } from "../features/room/session";
import { SpeakerTest } from "../features/voice/SpeakerTest";
import { Workspace } from "../features/workspace/Workspace";
import { parents } from "../features/workspace/pages";
import type { ScreenId } from "./screens";

const entryTitles = {
  login: "로그인",
  "login-code": "이메일로 가입",
  password: "비밀번호 찾기",
  "profile-setup": "프로필 만들기",
  consent: "언어와 음성 처리 동의",
  "device-check": "마이크와 스피커 점검",
} satisfies Partial<Record<ScreenId, string>>;

function Entry({ id }: { id: keyof typeof entryTitles }) {
  const { t } = useDisplay();
  const member = useMember();
  useEffect(() => {
    document.title = t(entryTitles[id]) + " · PingPong";
  }, [id, t]);
  if (id === "login") return <LoginScreen />;
  if (id === "profile-setup") return <SignupProfile />;
  if (id === "consent") return <SignupConsent />;
  return (
    <div className="gt gt-c">
      <section className="gt-l t-b">
        <p className="brand">
          <img className="pp-lockup" src="/wordmark.svg" alt="PingPong" />
        </p>
      </section>
      <section className="gt-r t-m">
        <div className="gt-in">
          <h1>{t(entryTitles[id])}</h1>
          {id === "device-check" ? (
            <>
              <p className="mut">
                {t(
                  "스피커 소리를 확인하세요. 마이크는 통화에 연결한 뒤 직접 켤 수 있어요.",
                )}
              </p>
              <SpeakerTest />
            </>
          ) : id === "password" ? (
            <PasswordReset />
          ) : (
            <EmailSignup />
          )}
          {id === "password" && member ? (
            <Link className="pp-link" to="/screens/set-account">
              {t("계정 설정으로 돌아가기")}
            </Link>
          ) : (
            <Link className="pp-link" to="/screens/login">
              {t("로그인으로 돌아가기")}
            </Link>
          )}
        </div>
      </section>
    </div>
  );
}

// 예시 사용자나 서버가 있어야만 성립하는 결과 화면은 실제 기능의 시작 화면을 연다.
const entryPaths: Partial<Record<ScreenId, keyof typeof entryTitles>> = {
  login: "login",
  "login-code": "login-code",
  password: "password",
  "profile-setup": "profile-setup",
  consent: "consent",
  code: "login",
  "code-ok": "login",
  "code-error": "login",
  guest: "login",
  "guest-check": "login",
  "guest-ready": "login",
  "device-check": "device-check",
  "mic-denied": "device-check",
  "error-login": "login",
  "error-session": "login",
  "error-otp": "login-code",
};
export function WebScreen({ backdrop = false }: { backdrop?: boolean }) {
  const { pathname } = useLocation();
  const current = useSession((s) => s.current);
  const member = useMember();
  const path = backdrop
    ? member
      ? "home"
      : "login"
    : pathname === "/"
      ? "login"
      : pathname.slice("/screens/".length);
  const id = Object.hasOwn(parents, path)
    ? parents[path as keyof typeof parents]
    : path;
  const entry = Object.hasOwn(entryPaths, id)
    ? entryPaths[id as ScreenId]
    : undefined;
  // 홈에서 만든 방에는 바로 들어간다. 이후 회원은 통화를 유지하며 홈과 서버를 오갈 수 있다.
  if (!backdrop && id === "home" && (!member || current?.freshHost))
    return (
      <Navigate to={current ? "/rooms/current" : "/screens/login"} replace />
    );
  if (!backdrop && current && (id === "party-call" || entry))
    return <Navigate to="/rooms/current" replace />;
  // 비밀번호 찾기는 회원도 연다. 로그인된 채 비밀번호만 잊었을 수 있다.
  if (!backdrop && member && (entry === "login" || entry === "login-code"))
    return <MemberRedirect />;
  if (id === "server-create")
    return (
      <>
        <WebScreen backdrop />
        {/* 창을 연 채 계정이 바뀌면 앞 회원이 적은 내용을 지운다. */}
        <ServerCreateScreen key={member?.userId} />
      </>
    );
  return (
    <div id="big" className="web">
      {entry ? (
        <main className="sc t-b v2" data-screen={entry}>
          <DisplaySelect entry />
          <Entry id={entry} />
        </main>
      ) : (
        <Workspace id={id} backdrop={backdrop} />
      )}
    </div>
  );
}
