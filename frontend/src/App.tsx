import { lazy, Suspense } from "react";
import { BrowserRouter, Navigate, useLocation } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RoomRealtime } from "./features/room/RoomRealtime";
import "./shared/styles/theme.css";
import "./shared/styles/design.css";
import "./shared/styles/app.css";
// 방 화면의 스타일이 위의 공통 스타일보다 뒤에 와야 글자 크기와 여백이 유지된다.
import { RoomCallBar } from "./features/room/RoomCallBar";

// 시안의 화면 목록과 샘플 저장소는 개발 서버에서만 불러온다.
const DevRoutes = import.meta.env.DEV
  ? lazy(() => import("./app/DevRoutes"))
  : null;
const VoiceScreen = lazy(() => import("./features/voice/VoiceScreen"));
const RoomScreen = lazy(async () => ({
  default: (await import("./features/room/RoomScreen")).RoomScreen,
}));
function Routes() {
  const { pathname } = useLocation();
  if (import.meta.env.DEV && DevRoutes) return <DevRoutes />;
  if (pathname === "/screens/set-myvoice")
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
const client = new QueryClient();
export function App() {
  return (
    <QueryClientProvider client={client}>
      <BrowserRouter>
        <RoomRealtime />
        <Suspense
          fallback={
            <span className="sr-only" role="status">
              화면을 여는 중
            </span>
          }
        >
          <Routes />
          <RoomCallBar />
        </Suspense>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
