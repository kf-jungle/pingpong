import { useEffect } from "react";
import { Link, Navigate, useLocation } from "react-router";
import { ServerCreateScreen } from "../features/channel/ServerCreateScreen";
import { LoginScreen } from "../features/onboarding/LoginScreen";
import { RoomHome } from "../features/room/RoomHome";
import { useSession } from "../features/room/session";
import { SpeakerTest } from "../features/voice/SpeakerTest";
import { Workspace } from "../features/workspace/Workspace";
import { parents } from "../features/workspace/pages";
import type { ScreenId } from "./screens";

const entryTitles = {
  "server-create": "새 서버 만들기",
  login: "로그인",
  code: "초대 코드로 입장",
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
  if (id === "server-create") return <ServerCreateScreen />;
  if (id === "login") return <LoginScreen />;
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
          {id === "code" ? (
            <RoomHome />
          ) : id === "device-check" ? (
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
                회원 기능을 준비하고 있어요. 게스트로 방을 만들거나 초대를 받을
                수 있어요.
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
                {id === "profile-setup" && (
                  <label>
                    닉네임
                    <input className="rev-input" />
                  </label>
                )}
                {id === "consent" && (
                  <>
                    <label>
                      <input type="checkbox" /> 서비스 이용약관
                    </label>
                    <label>
                      <input type="checkbox" /> 통화 중 음성 처리 및 통역
                    </label>
                  </>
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
  "server-create": "server-create",
  login: "login",
  "login-code": "login-code",
  password: "password",
  "profile-setup": "profile-setup",
  consent: "consent",
  code: "code",
  "code-ok": "code",
  "code-error": "code",
  guest: "code",
  "guest-check": "code",
  "guest-ready": "code",
  "device-check": "device-check",
  "mic-denied": "device-check",
  "error-login": "login",
  "error-session": "login",
  "error-otp": "login-code",
};
export function WebScreen({ backdrop = false }: { backdrop?: boolean }) {
  const { pathname } = useLocation();
  const current = useSession((s) => s.current);
  const path =
    backdrop || pathname === "/" ? "login" : pathname.slice("/screens/".length);
  const id = Object.hasOwn(parents, path)
    ? parents[path as keyof typeof parents]
    : path;
  const entry = Object.hasOwn(entryPaths, id)
    ? entryPaths[id as ScreenId]
    : undefined;
  // 회원 세션 연동 전에는 배포 화면의 방 참여자도 게스트다.
  if (!backdrop && id === "home")
    return (
      <Navigate to={current ? "/rooms/current" : "/screens/login"} replace />
    );
  if (
    !backdrop &&
    current &&
    (id === "party-call" || (entry && id !== "server-create"))
  )
    return <Navigate to="/rooms/current" replace />;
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
