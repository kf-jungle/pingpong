import { useEffect } from "react";
import { Link, Navigate, useLocation } from "react-router";
import { ServerCreateScreen } from "../features/channel/ServerCreateScreen";
import { useMember } from "../features/account/account";
import { MemberRedirect } from "../features/account/MemberRedirect";
import { SignupConsent, SignupProfile } from "../features/account/Signup";
import { LoginScreen } from "../features/onboarding/LoginScreen";
import { useSession } from "../features/room/session";
import { SpeakerTest } from "../features/voice/SpeakerTest";
import { Workspace } from "../features/workspace/Workspace";
import { parents } from "../features/workspace/pages";
import type { ScreenId } from "./screens";

const entryTitles = {
  login: "로그인",
  "login-code": "이메일 인증번호",
  password: "비밀번호로 로그인",
  "profile-setup": "프로필 만들기",
  consent: "언어와 음성 처리 동의",
  "device-check": "마이크와 스피커 점검",
} satisfies Partial<Record<ScreenId, string>>;

function Entry({ id }: { id: keyof typeof entryTitles }) {
  useEffect(() => {
    document.title = entryTitles[id] + " · PingPong";
  }, [id]);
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
          <h1>{entryTitles[id]}</h1>
          {id === "device-check" ? (
            <>
              <p className="mut">
                스피커 소리를 확인하세요. 마이크는 통화에 연결한 뒤 직접 켤 수
                있어요.
              </p>
              <SpeakerTest />
            </>
          ) : (
            <>
              <p className="mut">
                이메일 로그인은 준비하고 있어요. Google로 로그인하거나 게스트로
                방을 만들 수 있어요.
              </p>
              <fieldset disabled className="pp-stack">
                {id === "password" && (
                  <>
                    <label>
                      이메일
                      <input className="rev-input" type="email" />
                    </label>
                    <label>
                      비밀번호
                      <input className="rev-input" type="password" />
                    </label>
                  </>
                )}
                {id === "login-code" && (
                  <label>
                    이메일 인증번호
                    <input
                      className="rev-input"
                      inputMode="numeric"
                      maxLength={6}
                    />
                  </label>
                )}
                <button className="btn pri blk" type="button">
                  {id === "password" ? "로그인" : "계속하기"}
                </button>
              </fieldset>
            </>
          )}
          <Link to="/screens/login">로그인으로 돌아가기</Link>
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
  // 방에 있으면 회원도 게스트처럼 현재 방으로 돌아간다. 방이 없는 홈은 회원만 볼 수 있다.
  if (!backdrop && id === "home" && (current || !member))
    return (
      <Navigate to={current ? "/rooms/current" : "/screens/login"} replace />
    );
  if (!backdrop && current && (id === "party-call" || entry))
    return <Navigate to="/rooms/current" replace />;
  if (
    !backdrop &&
    member &&
    (entry === "login" || entry === "login-code" || entry === "password")
  )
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
          <Entry id={entry} />
        </main>
      ) : (
        <Workspace id={id} backdrop={backdrop} />
      )}
    </div>
  );
}
