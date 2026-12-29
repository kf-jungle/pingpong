import { inviteCodeFromPath } from "../features/room/roomSchemas";
import { useLocation, useNavigate } from "react-router";
import { byId, type ScreenId } from "./screens";
import { useInvitation } from "../features/onboarding/invitation";
import { read, update } from "./store";
export function useScreen() {
  const location = useLocation();
  if (
    location.pathname.startsWith("/rooms/") ||
    inviteCodeFromPath(location.pathname) !== null
  )
    return "home";
  return byId.get(location.pathname.split("/").pop() ?? "")?.id ?? "party-call";
}

// 한 설정 창 속 탭과 여러 단계의 확인 창은 처음 연 화면을 공유한다.
const groups: ScreenId[][] = [
  [
    "server-options",
    "options-admin",
    "members",
    "roles",
    "automod",
    "review",
    "bans",
    "audit",
    "server-invites",
    "glossary",
    "channel-settings",
  ],
  ["party-confirm", "party-invite"],
  ["invite-active", "invite-reset", "invite-off", "invite-ended"],
  ["share-pick", "watch"],
  [
    "meaning",
    "correction",
    "corrected",
    "my-meaning",
    "call-fix",
    "my-corrected",
    "error-fix",
  ],
  ["voice-enroll", "voice-ready", "error-quality", "error-voice"],
  ["dm-call", "video"],
  ["upload", "error-upload"],
  ["server-create", "drafts", "error-draft"],
];
function group(id: ScreenId) {
  if (id.startsWith("set-") || id === "error-sync") return "settings";
  if (id.startsWith("rec-")) return "records";
  return groups.find((g) => g.includes(id))?.[0] ?? id;
}
type Origin = { from: ScreenId; agent: boolean; command?: string };
export function useGo() {
  const navigate = useNavigate();
  const current = useScreen();
  const location = useLocation();
  const origin: Origin | undefined = location.state?.origin;
  function go(id: ScreenId, reopenAgent = false, command?: string) {
    if (id === "code-ok" && useInvitation.getState().pending) {
      void navigate("/rooms/join");
      return;
    }
    if (id === current) return;
    const same = group(id) === group(current);
    const replace = same && !!origin;
    const next: Origin = replace
      ? origin
      : {
          from:
            id === "code-error" && current === "code" && origin?.from === "home"
              ? "home"
              : current,
          agent: reopenAgent,
          command,
        };
    // 새로고침 후 실제 초대를 시연으로 오인하지 않도록 초대 유형만 남긴다.
    const state =
      id === "code-ok"
        ? {
            origin: next,
            numericInvite: read().invitePreview?.code === read().code,
          }
        : { origin: next };
    void navigate("/screens/" + id, { replace, state });
  }
  function back(fallback?: ScreenId) {
    if (origin && window.history.state?.idx > 0) {
      if (origin.agent) update({ agent: true, commandQuery: null });
      // 자막 설정이 바뀌었으면 방 채팅을 유지하면서 해당 자막 상태로 복귀한다.
      if (
        group(current) === "settings" &&
        ["room-chat", "party-call", "no-cc", "no-cc-chat"].includes(origin.from)
      ) {
        const chat =
          origin.from === "room-chat" || origin.from === "no-cc-chat";
        const target = read().cc
          ? chat
            ? "room-chat"
            : "party-call"
          : chat
            ? "no-cc-chat"
            : "no-cc";
        if (target !== origin.from) {
          void navigate("/screens/" + target, { replace: true });
          return true;
        }
      }
      void navigate(-1);
      return true;
    }
    if (fallback) {
      void navigate("/screens/" + fallback, { replace: true });
      return true;
    }
    return false;
  }
  return Object.assign(go, {
    back,
    current,
    from: origin?.from,
    command: origin?.command,
  });
}
