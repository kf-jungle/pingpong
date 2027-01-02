import { useDisplay } from "./shared/display/language";
import { DisplayProvider } from "./shared/display/DisplayProvider";
import { NotificationCenter } from "./features/settings/NotificationCenter";
import { PermissionHost } from "./features/settings/permissionHost";
import { lazy, Suspense, useEffect, useState } from "react";
import { BrowserRouter, Navigate, useLocation } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useMember } from "./features/account/account";
import { bindVoiceOwner, restoreAccountVoice } from "./features/voice/sample";
import { AccountGate } from "./features/account/AccountGate";
import { PrivacyNotice } from "./features/account/PrivacyNotice";
import { RoomRealtime } from "./features/room/RoomRealtime";
import { VoiceReportProvider } from "./features/room/ParticipantItem";
import "./shared/styles/theme.css";
import "./shared/styles/design.css";
import "./shared/styles/app.css";
// 방 화면의 스타일이 위의 공통 스타일보다 뒤에 와야 글자 크기와 여백이 유지된다.
import { RoomCallBar } from "./features/room/RoomCallBar";
import { AgentReplyNotice } from "./features/agent/AgentReplyNotice";
import { UtteranceCheckCard } from "./features/glossary/UtteranceCheckCard";
// 통화 도중 네트워크가 끊겨도 설정과 방을 오가며 마이크를 제어할 수 있어야 한다.
import { RoomScreen } from "./features/room/RoomScreen";
import { ServerJoinScreen } from "./features/channel/ServerJoinScreen";
import { serverInviteFromPath } from "./features/channel/serverInviteApi";
import { ServerMembers } from "./features/moderation/ServerMembers";
import VoiceScreen from "./features/voice/VoiceScreen";
import { WebScreen } from "./app/WebScreen";

// 시안의 화면 목록과 샘플 저장소는 개발 서버에서만 불러온다.
const DevRoutes = import.meta.env.DEV
  ? lazy(() => import("./app/DevRoutes"))
  : null;

function Routes() {
  const { pathname, search } = useLocation();
  const member = useMember();
  const owner = member?.userId ?? null;
  const voiceScreen = [
    "/screens/voice-enroll",
    "/screens/voice-delete",
    "/screens/set-myvoice",
    "/rooms/current",
    "/screens/room",
  ].includes(pathname);
  useEffect(() => {
    // 개발 화면의 예시 회원은 실제 로그인 사용자가 아니다.
    const expected = import.meta.env.DEV ? undefined : owner;
    if (expected !== undefined) bindVoiceOwner(expected);
    if (expected === null || !voiceScreen) return;
    const refresh = () => {
      void restoreAccountVoice(expected).catch(() => {
        // 일시적인 조회 장애로 현재 탭의 삭제 수단을 잃지 않는다.
      });
    };
    refresh();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [owner, voiceScreen, member?.aiProcessing]);
  const serverInvite = serverInviteFromPath(pathname);
  if (serverInvite !== null)
    return (
      <>
        <WebScreen backdrop />
        <ServerJoinScreen key={serverInvite} code={serverInvite} />
      </>
    );
  if (pathname === "/screens/members" || pathname === "/screens/roles") {
    const ids = new URLSearchParams(search).getAll("server_id");
    // 서버가 선택되지 않은 개발 화면만 기존 시안을 사용한다.
    if (ids.length || !import.meta.env.DEV) {
      const serverId = ids.length === 1 ? ids[0] : "";
      return (
        <ServerMembers
          key={serverId}
          serverId={serverId}
          showRoles={pathname === "/screens/roles"}
        />
      );
    }
  }
  if (import.meta.env.DEV && pathname === "/screens/channel-settings") {
    const params = new URLSearchParams(search);
    if (params.has("server_id") || params.has("channel_id"))
      return (
        <AccountGate>
          <WebScreen />
        </AccountGate>
      );
  }
  if (import.meta.env.DEV && DevRoutes) return <DevRoutes />;
  if (
    [
      "/screens/set-myvoice",
      "/screens/voice-ready",
      "/screens/error-voice",
      "/screens/error-quality",
    ].includes(pathname)
  )
    return <Navigate to="/screens/voice-enroll" replace />;
  if (
    pathname === "/screens/voice-enroll" ||
    pathname === "/screens/voice-delete"
  )
    return (
      <VoiceScreen
        key={pathname}
        deleting={pathname === "/screens/voice-delete"}
      />
    );
  return <RoomScreen key={pathname} />;
}

function Pages() {
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  const { t } = useDisplay();
  // 안내만 읽는 화면이다. 로그인 확인이나 방 연결을 시작하지 않는다.
  if (useLocation().pathname === "/privacy") return <PrivacyNotice />;
  return (
    <>
      <RoomRealtime />
      <VoiceReportProvider>
        <Suspense
          fallback={
            <span className="sr-only" role="status">
              {t("화면을 여는 중")}
            </span>
          }
        >
          {/* 개발 서버의 시안은 예시 회원을 쓰므로 실제 로그인을 확인하지 않는다. */}
          {import.meta.env.DEV ? (
            <Routes />
          ) : (
            <AccountGate>
              <NotificationCenter host={host} />
              <PermissionHost.Provider value={setHost}>
                <Routes />
              </PermissionHost.Provider>
            </AccountGate>
          )}
          <RoomCallBar />
          <UtteranceCheckCard />
          <AgentReplyNotice />
        </Suspense>
      </VoiceReportProvider>
    </>
  );
}

const client = new QueryClient();
export function App() {
  return (
    <QueryClientProvider client={client}>
      <BrowserRouter>
        <DisplayProvider>
          <Pages />
        </DisplayProvider>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
