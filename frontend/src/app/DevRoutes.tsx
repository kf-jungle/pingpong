import { inviteCodeFromPath } from "../features/room/roomSchemas";
import { useEffect, useState, type FormEvent } from "react";
import { useLocation, useNavigate } from "react-router";
import { action, control, dismiss } from "./actions";
import { ChatOverlay, type ChatTool } from "../features/chat/ChatOverlay";
import { PostEditor } from "../features/chat/Post";
import { ContextMenu, menuTarget, type Menu } from "./ContextMenu";
import { useGo, useScreen } from "./navigation";
import { byId } from "./screens";
import { views } from "./views";
import { createParty, notify, read, update, useDemo } from "./store";
import { hidesDemoCall, useRoomCall } from "../features/room/roomCall";
import { useSession } from "../features/room/session";
import VoiceScreen from "../features/voice/VoiceScreen";
import { RoomScreen } from "../features/room/RoomScreen";
import { CallDevPage } from "../features/call/CallDevPage";
import { MicPermissionHelp } from "../features/onboarding/MicPermissionHelp";
import { SpeechDemo } from "../features/call/SpeechDemo";
import { DevPages } from "./DevPages";
import { ScreenCanvas } from "./ScreenCanvas";
import { hasCanvasReturnFlag, setCanvasReturnFlag } from "./screenCanvasLayout";
function Screen() {
  const id = useScreen(),
    go = useGo(),
    navigate = useNavigate();
  const screen = byId.get(id)!,
    View = views[id];
  const [tool, setTool] = useState<ChatTool | null>(null);
  const [menu, setMenu] = useState<Menu | null>(null);
  // 좁은 내 목소리 화면에서만 목록을 접고, 다른 화면의 사이드바 설정은 보존한다.
  const [voiceFold, setVoiceFold] = useState<boolean | null>(null);
  useEffect(() => {
    if (screen.base !== "set-myvoice") return;
    const narrow = window.matchMedia("(max-width: 720px)");
    const resize = () => setVoiceFold(narrow.matches ? true : null);
    resize();
    narrow.addEventListener("change", resize);
    return () => narrow.removeEventListener("change", resize);
  }, [screen.base]);
  const micError = useDemo((s) => s.micError);
  const folded = useDemo((s) => s.folded),
    notice = useDemo((s) => s.notice);
  useEffect(() => {
    document.title = screen.title + " · PingPong";
    function onKey(e: KeyboardEvent) {
      if (
        e.defaultPrevented ||
        (useRoomCall.getState().call && /^F(7|8|9|10)$/.test(e.key))
      )
        return;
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
        className={screen.classes + ((voiceFold ?? folded) ? " sy-fold" : "")}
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
          if (
            voiceFold !== null &&
            (button.dataset.ui === "fold" ||
              button.dataset.go === "set-myvoice")
          ) {
            setVoiceFold(!voiceFold);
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
function CanvasReturnBar() {
  const navigate = useNavigate();
  const [visible, setVisible] = useState(() => hasCanvasReturnFlag());
  if (!visible) return null;
  return (
    <aside className="dev-canvas-return" aria-label="캔버스 복귀">
      <button
        type="button"
        onClick={() => {
          setCanvasReturnFlag(false);
          void navigate("/dev/canvas");
        }}
      >
        ← 캔버스로
      </button>
      <button
        type="button"
        aria-label="복귀 버튼 닫기"
        onClick={() => {
          setCanvasReturnFlag(false);
          setVisible(false);
        }}
      >
        ✕
      </button>
    </aside>
  );
}

export default function DevRoutes() {
  const { pathname } = useLocation();
  const inRoom = useSession((s) => !!s.current);
  if (
    inRoom &&
    (pathname === "/screens/voice-enroll" ||
      pathname === "/screens/voice-delete")
  )
    return (
      <>
        <VoiceScreen
          key={pathname}
          deleting={pathname === "/screens/voice-delete"}
        />
        <CanvasReturnBar />
      </>
    );
  if (pathname === "/dev/speech") return <SpeechDemo />;
  if (pathname === "/dev/call") return <CallDevPage />;
  if (pathname === "/dev/canvas") return <ScreenCanvas />;
  if (pathname.startsWith("/dev/"))
    return <DevPages api={pathname === "/dev/api"} />;
  if (inviteCodeFromPath(pathname) !== null || pathname.startsWith("/rooms/"))
    return (
      <>
        <RoomScreen key={pathname} home={<Screen />} />
        <CanvasReturnBar />
      </>
    );
  return (
    <>
      <Screen key={pathname} />
      <CanvasReturnBar />
    </>
  );
}
