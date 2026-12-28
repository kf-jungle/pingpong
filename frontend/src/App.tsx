import { lazy, Suspense, useEffect, useState, type FormEvent } from "react";
import {
  BrowserRouter,
  Navigate,
  useLocation,
  useNavigate,
} from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { action, control, dismiss } from "./app/actions";
import { ChatOverlay, type ChatTool } from "./features/chat/ChatOverlay";
import { PostEditor } from "./features/chat/Post";
import { ContextMenu, menuTarget, type Menu } from "./app/ContextMenu";
import { useGo, useScreen } from "./app/navigation";
import { byId } from "./app/screens";
import { views } from "./app/views";
import { createParty, notify, read, update, useDemo } from "./app/store";
import { RoomRealtime } from "./features/room/RoomRealtime";
import { hidesDemoCall, useRoomCall } from "./features/room/roomCall";
import { useSession } from "./features/room/session";
import { CallDevPage } from "./features/call/CallDevPage";
import { MicPermissionHelp } from "./features/onboarding/MicPermissionHelp";
import { SpeechDemo } from "./features/call/SpeechDemo";
import { DevPages } from "./app/DevPages";
import "./shared/styles/theme.css";
import "./shared/styles/design.css";
import "./shared/styles/app.css";
// 방 화면의 스타일이 위의 공통 스타일보다 뒤에 와야 글자 크기와 여백이 유지된다.
import { RoomCallBar } from "./features/room/RoomCallBar";

function Screen() {
  const id = useScreen(),
    go = useGo(),
    navigate = useNavigate();
  const screen = byId.get(id)!,
    View = views[id];
  const [tool, setTool] = useState<ChatTool | null>(null);
  const [menu, setMenu] = useState<Menu | null>(null);
  const micError = useDemo((s) => s.micError);
  const folded = useDemo((s) => s.folded),
    notice = useDemo((s) => s.notice);
  useEffect(() => {
    document.title = screen.title + " · PingPong";
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        if (tool) setTool(null);
        else if (read().editPost) update({ editPost: null });
        else if (menu) setMenu(null);
        else dismiss(id, go);
        return;
      }
      if (
        e.target instanceof Element &&
        e.target.closest("input,textarea,select,[contenteditable=true]")
      )
        return;
      const keys: Record<string, string> = {
        F7: "agent",
        F8: "mic",
        F9: "translate",
        F10: "listen",
        F11: "share",
      };
      if (import.meta.env.DEV && keys[e.key]) {
        e.preventDefault();
        // 임시방 홈이나 실제 통화 중에는 통화 시안의 단축키가 다른 통화를 제어하지 않게 한다.
        if (
          keys[e.key] !== "agent" &&
          (hidesDemoCall(useRoomCall.getState()) ||
            (id === "home" && useSession.getState().current))
        )
          return;
        if (
          e.key === "F8" &&
          (e.repeat || !document.querySelector('[data-ctl="mic"]'))
        )
          return;
        control(keys[e.key], go);
      }
      if (
        import.meta.env.DEV &&
        e.key.toLowerCase() === "m" &&
        !e.metaKey &&
        !e.ctrlKey
      )
        void navigate("/dev/screens");
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [id, menu, screen, go, navigate, tool]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => notify(""), 2400);
    return () => clearTimeout(timer);
  }, [notice]);
  function submit(e: FormEvent<HTMLDivElement>) {
    e.preventDefault();
    if (!(e.target instanceof HTMLFormElement)) return;
    const form = new FormData(e.target);
    if (e.target.id === "party-form") {
      const dest = createParty(form);
      if (dest) go(dest);
      return;
    }
    if (e.target.dataset.form === "create-chat") {
      const channel = String(form.get("channel") ?? "").trim();
      if (!channel || read().channels.includes(channel)) {
        notify("새 채팅방 이름을 입력해 주세요.");
        return;
      }
      update((s) => ({ channels: [...s.channels, channel], channel }));
      go("channel-text");
    }
  }
  return (
    <div id="big">
      <h1 className="sr-only">PingPong</h1>
      <div
        key={id}
        className={screen.classes + (folded ? " sy-fold" : "")}
        data-screen={screen.base}
        data-edge="none"
        data-bt="fill"
        data-tex="-"
        data-ls="card"
        data-fd="fill"
        data-fl="top"
        data-ph="left"
        onClick={(e) => {
          const target = e.target;
          if (!(target instanceof Element)) return;
          const button = target.closest<HTMLElement>("button, [data-go]");
          if (!button) {
            if (target.matches(".sy-layer,.scrim")) dismiss(id, go);
            if (read().menu) update({ menu: false });
            return;
          }
          if (button.closest(".context-menu,.assistant-panel")) {
            if (button.dataset.go) {
              update({ agent: false, commandQuery: null });
              if (button.dataset.go === "set-agent") go("set-agent", true);
              else action(button, id, go);
            }
            return;
          }
          const dest = button.dataset.go;
          const composer = button.closest(".wr");
          if (composer && (dest === "upload" || dest === "schedule")) {
            setTool({
              kind: dest,
              draft: composer.querySelector("input")?.value ?? "",
            });
            return;
          }
          if (
            dest === "search" &&
            [
              "dm",
              "dm-group",
              "channel-text",
              "chat-casual",
              "thread",
            ].includes(id)
          ) {
            const messages = Array.from(
              e.currentTarget.querySelectorAll(
                ".tx .mb > p, .tx .my-message p",
              ),
            )
              .map((el) => el.textContent.trim())
              .filter(Boolean);
            setTool({ kind: "search", messages });
            return;
          }
          if ("quick" in button.dataset) {
            const el = button.closest<HTMLElement>(menuTarget);
            if (el) setMenu({ x: e.clientX, y: e.clientY, el });
            return;
          }
          action(button, id, go);
        }}
        onContextMenu={(e) => {
          if (!(e.target instanceof Element)) return;
          const el = e.target.closest<HTMLElement>(menuTarget);
          if (el) {
            e.preventDefault();
            setMenu({ x: e.clientX, y: e.clientY, el });
          }
        }}
        onChange={(e) => {
          const target = e.target;
          if (target instanceof HTMLInputElement) {
            if (target.name === "room-type" || target.name === "intent") {
              const field = e.currentTarget.querySelector<
                HTMLInputElement | HTMLSelectElement
              >(
                target.name === "intent"
                  ? '[name="custom"]'
                  : '[name="existing"]',
              );
              if (field)
                field.disabled = !["2", "existing"].includes(target.value);
            }
          }
        }}
        onSubmit={submit}
      >
        <View />
        <PostEditor />
        {tool && <ChatOverlay tool={tool} close={() => setTool(null)} />}
        {menu && <ContextMenu menu={menu} close={() => setMenu(null)} />}
        {micError && (
          <aside className="call-mic-error">
            <p role="alert">{micError}</p>
            <MicPermissionHelp />
            <button
              className="btn"
              type="button"
              onClick={() => update({ micError: null })}
            >
              닫기
            </button>
          </aside>
        )}
        {notice && (
          <div role="status" className="app-notice">
            {notice}
          </div>
        )}
      </div>
    </div>
  );
}
const RoomScreen = lazy(async () => ({
  default: (await import("./features/room/RoomScreen")).RoomScreen,
}));
function Routes() {
  const { pathname } = useLocation();
  if (!import.meta.env.DEV) {
    // 새 시안이 추가되어도 배포 웹에서는 실제 방과 목소리 관리 화면만 연다.
    if (pathname === "/screens/set-myvoice")
      return <Navigate to="/screens/voice-enroll" replace />;
    if (
      pathname === "/screens/voice-enroll" ||
      pathname === "/screens/voice-delete"
    )
      return <Screen key={pathname} />;
    return <RoomScreen key={pathname} />;
  }
  if (import.meta.env.DEV && pathname === "/dev/speech") return <SpeechDemo />;
  if (import.meta.env.DEV && pathname === "/dev/call") return <CallDevPage />;
  if (import.meta.env.DEV && pathname.startsWith("/dev/"))
    return <DevPages api={pathname === "/dev/api"} />;
  if (pathname.startsWith("/i/") || pathname.startsWith("/rooms/"))
    return <RoomScreen key={pathname} home={<Screen />} />;
  return <Screen key={pathname} />;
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
