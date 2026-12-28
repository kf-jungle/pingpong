import {
  requestConsent,
  needsTranscriptConsent,
  stopRecording,
  grantConsent,
  addListener,
} from "../features/records/consent";
import { postRef, reactTo, startThread } from "../features/chat/posts";
import { toggleMicrophone } from "../features/call/toggleMicrophone";
import { checkInvite } from "../features/onboarding/invitation";
import {
  createParty,
  move,
  notify,
  people,
  read,
  servers,
  switchServer,
  serverRooms,
  inScope,
  scopedTerm,
  update,
  type ParticipantId,
} from "./store";
import { byId, type ScreenId } from "./screens";

type Go = ReturnType<typeof import("./navigation").useGo>;
const navigateTo: Record<string, ScreenId> = {
  assistant: "set-agent",
  config: "set-agent",

  plugin: "plugin",

  "dm-video": "video",
  viewers: "viewers",
  delvoice: "voice-delete",
  later: "rec-join",
  erase: "rec-delete",
  sample: "rec-sample",
  query: "rec-query",
  game: "game-edit",
  "accept-term": "term-recommend",
  reissue: "invite-reset",
  revoke: "invite-off",
  "retry-draft": "drafts",
  verify: "profile-setup",
};
const next: Partial<Record<ScreenId, ScreenId>> = {
  "rec-start": "rec-wait",
  "rec-refuse": "rec-wait",
  "rec-wait": "party-call",
  "rec-me": "party-call",
  "rec-alex": "party-call",
  "rec-join": "party-call",
  "rec-live": "rec-end",
  "rec-sample": "rec-end",
  "rec-end": "rec-stop",
  "rec-stop": "rec-wait",
  "rec-delete": "rec-start",
  "rec-query": "rec-sample",
  "block-confirm": "blocked",
  "invite-off": "invite-ended",
  "game-edit": "server-options",
  "voice-delete": "set-myvoice",
  shared: "party-call",
  plugin: "set-agent",
  meaning: "correction",
  "my-meaning": "call-fix",
  "my-corrected": "call-fix",
  corrected: "correction",
};
export function copy(text: string) {
  if (!navigator.clipboard) {
    notify("이 환경에서는 복사할 수 없어요.");
    return;
  }
  void navigator.clipboard.writeText(text).then(
    () => notify("복사했어요."),
    () => notify("클립보드 권한을 확인해 주세요."),
  );
}
export function control(key: string, go: Go) {
  const s = read();
  switch (key) {
    case "mic":
      void toggleMicrophone();
      break;
    case "listen":
      update({ listening: !s.listening });
      break;
    case "translate":
      update({ translated: !s.translated });
      break;
    case "share":
      if (s.sharing) {
        update({ sharing: false });
        if (go.current === "watch") go.back(s.cc ? "party-call" : "no-cc");
      } else go("share-pick");
      break;
    case "agent":
      update({ agent: !s.agent, commandQuery: null });
      break;
  }
}
export function dismiss(id: ScreenId, go: Go) {
  const s = read();
  if (s.agent || s.menu) {
    update({ agent: false, menu: false, commandQuery: null });
    return;
  }
  if (
    ((id === "term-add" && go.command) ||
      (id === "term-recommend" && go.from === "round-report")) &&
    go.back()
  )
    return;
  if (
    id !== "terms-panel" &&
    id !== "term-add" &&
    id !== "term-recommend" &&
    go.back()
  )
    return;
  if (
    id.startsWith("set-") ||
    [
      "search",
      "upload",
      "schedule",
      "thread",
      "channel-create",
      "report",
    ].includes(id)
  ) {
    go("channel-text");
    return;
  }
  if (
    id.startsWith("rec-") ||
    [
      "my-meaning",
      "meaning",
      "my-corrected",
      "corrected",
      "correction",
      "call-fix",
    ].includes(id)
  ) {
    go(s.cc ? "party-call" : "no-cc");
    return;
  }
  if (id === "term-add" || id === "term-recommend") {
    go("terms-panel");
    return;
  }
  if (id === "terms-panel") {
    go(s.glossaryOrigin);
    return;
  }
  if (window.history.state?.idx > 0) {
    window.history.back();
    return;
  }
  go(
    ["term-add", "term-recommend"].includes(id)
      ? "terms-panel"
      : id === "text-new"
        ? "channel-text"
        : s.cc
          ? "party-call"
          : "no-cc",
  );
}
function confirm(id: ScreenId, button: HTMLElement, go: Go) {
  const s = read();
  const get = (name: string) =>
    button
      .closest('[role="dialog"]')
      ?.querySelector<HTMLInputElement>('[name="' + name + '"]');
  if (id === "scenario") {
    const scenario = get("scenario")?.value;
    const error = byId.get("error-" + scenario);
    if (error) go(error.id);
    else dismiss(id, go);
    return;
  }
  if (id === "term-add" || id === "term-recommend" || id === "error-term") {
    const word = get("term")?.value.trim(),
      meaning = get("meaning")?.value.trim();
    if (!word || !meaning) {
      notify("한국어 용어와 뜻을 입력해 주세요.");
      return;
    }
    const found = s.terms.find((t) => inScope(t, s) && t.word === word);
    if (found?.scope === "server") {
      notify("서버 용어는 관리자만 수정할 수 있어요.");
      return;
    }
    if (
      found &&
      s.editing !== word &&
      !window.confirm("기존 뜻 ‘" + found.meaning + "’을 바꿀까요?")
    )
      return;
    update({
      editing: "",
      terms: [
        scopedTerm(
          word,
          meaning,
          get("scope")?.value ?? (s.current === null ? "personal" : "room"),
        ),
        ...s.terms.filter(
          (t) =>
            !inScope(t, s) ||
            (t.word !== word && (id !== "term-add" || t.word !== s.editing)),
        ),
      ],
    });
    if ((go.command || go.from === "round-report") && go.back()) {
      notify("용어를 추가했어요.");
      return;
    }
    go("terms-panel");
    return;
  }
  if (id === "correction" || id === "call-fix" || id === "error-fix") {
    const label = button
      .closest('[role="dialog"]')
      ?.querySelector<HTMLInputElement>('input[type="radio"]:checked');
    const meaning =
      (label?.value === "2" ? get("custom")?.value.trim() : undefined) ||
      label?.parentElement?.textContent?.trim() ||
      "체력이 거의 없다";
    if (label?.value === "2" && !get("custom")?.value.trim()) {
      notify("뜻을 입력해 주세요.");
      return;
    }
    const word = id === "call-fix" ? "개피" : "서쪽";
    update({
      fixed: meaning,
      terms: [
        scopedTerm(word, meaning, get("only")?.checked ? "room" : "personal"),
        ...s.terms.filter(
          (t) => t.scope === "server" || !inScope(t, s) || t.word !== word,
        ),
      ],
    });
    notify("용어집을 갱신했어요. 다음 발화부터 적용돼요.");
    go(id === "call-fix" ? "my-corrected" : "corrected");
    return;
  }
  if (id === "invite-reset") {
    const seq = s.inviteSequence + 1;
    const code =
      seq === 1
        ? "VAX-5QZ"
        : "PP" +
          seq.toString(8).replaceAll("0", "X").padStart(4, "K").slice(-4);
    update({
      inviteSequence: seq,
      inviteActive: true,
      inviteCode: code.replace("-", "").replace(/^(.{3})/, "$1-"),
      inviteUntil:
        s.inviteTtl === "0" ? null : Date.now() + Number(s.inviteTtl) * 3600000,
    });
    notify("새 초대 코드를 발급했어요.");
    go("invite-active");
    return;
  }
  if (id === "invite-off") update({ inviteActive: false });
  const destination = next[id];
  if (!destination) {
    notify("이 화면에 연결된 동작이 없어요.");
    return;
  }
  if (destination === "rec-wait" && needsTranscriptConsent()) {
    go("set-privacy");
    return;
  }
  if (destination === "rec-wait") requestConsent();
  else if (
    id.startsWith("rec-") &&
    destination !== "rec-end" &&
    destination !== "rec-sample"
  )
    stopRecording();
  if (id === "rec-delete") notify("시연 기록을 삭제했어요.");
  if (id === "rec-query") notify("기록에서 찾은 위치는 바위 뒤예요.");
  if (id === "voice-delete") notify("등록한 목소리를 삭제했어요.");
  if (id === "shared") notify("공용 설정 변경 시연을 마쳤어요.");
  if (id === "game-edit")
    update({
      games: { ...s.games, [s.server]: get("newGame")?.value || s.server },
    });
  if (destination === "party-call" && go.back()) return;
  if (
    (id === "game-edit" || id === "voice-delete" || id === "plugin") &&
    go.back()
  )
    return;
  go(destination);
}
export function action(button: HTMLElement, id: ScreenId, go: Go) {
  const d = button.dataset,
    s = read(),
    p = d.pp ?? "",
    label = button.textContent.trim();
  if (d.person && Object.hasOwn(people, d.person))
    update({ selected: d.person as ParticipantId });
  if (d.ui !== "servers" && s.menu) update({ menu: false });
  if ("return" in d) {
    const fallback =
      d.tab === "board" ? "party-board" : byId.get(d.go ?? "")?.id;
    go.back(fallback ?? "channel-text");
    return;
  }
  if (
    d.go === "party-call" &&
    id === "set-translate" &&
    go.from &&
    [
      "room-chat",
      "no-cc-chat",
      "no-cc",
      "party-call",
      "dm-call",
      "video",
    ].includes(go.from)
  ) {
    go.back("party-call");
    return;
  }
  if (d.go === "chat-casual") update({ channel: "잡담" });
  if (p === "camera" && (id === "dm-call" || id === "video")) {
    go(id === "dm-call" ? "video" : "dm-call");
    return;
  }
  if (p === "cc" && id === "set-translate") {
    update({ cc: !s.cc });
    return;
  }
  if ("directoryOpen" in d) {
    const name = button
      .closest("li")
      ?.querySelector("b.t")
      ?.textContent?.trim();
    if (name) switchServer(name);
  }
  if (d.go === "channel-settings" && id === "channel-voice")
    update({
      settingsChannel: s.rooms.find((r) => r.id === s.preview)?.name ?? "",
    });
  if (d.go === "dm" || d.go === "dm-call" || p === "dm-video") {
    const peer =
      d.peer ??
      (id === "call-member" || id === "profile-card" ? s.selected : s.peer);
    if (Object.hasOwn(people, peer))
      update({ peer: peer as ParticipantId, privateChat: false });
  }
  if (d.ui === "servers") {
    if (id === "server-menu") go.back("channel-text");
    else update({ menu: !s.menu });
    return;
  }
  if (d.ui === "fold") {
    update({ folded: !s.folded });
    return;
  }
  if ("translatePost" in d) {
    const target = postRef(button);
    if (target)
      update({ editPost: { target, remove: false, translation: true } });
    else notify("이 예시 메시지는 편집할 수 없어요.");
    return;
  }
  if (d.ui === "terms" || "addTerm" in d || "editWord" in d) {
    if (d.ui === "terms" && id !== "terms-panel")
      update({ glossaryOrigin: id });
    go(d.ui === "terms" ? "terms-panel" : "term-add");
    return;
  }
  if (d.ui === "settings") {
    go("set-voice");
    return;
  }
  if (d.ui === "members") {
    go("members");
    return;
  }
  if (p === "send-files") {
    notify("첨부 파일 전송 시연을 마쳤어요.");
    go.back("channel-text");
    return;
  }
  if (p === "resend") {
    notify("인증번호를 다시 보냈어요. (시연)");
    if (id === "error-otp") go("login-code");
    return;
  }
  if (id === "error-otp" && p === "verify") {
    notify("인증번호를 다시 받아 주세요.");
    return;
  }
  if (
    d.ui === "close" ||
    d.ui === "close-status" ||
    "dismiss" in d ||
    p === "done" ||
    p === "cancel"
  ) {
    dismiss(id, go);
    return;
  }
  if ("confirm" in d || d.ui === "apply") {
    confirm(id, button, go);
    return;
  }
  if (d.ctl) {
    control(d.ctl, go);
    return;
  }
  const chat = id === "room-chat" || id === "no-cc-chat",
    cc = !id.startsWith("no-cc");
  if (id === "video" || id === "dm-call") {
    if ("cc" in d) {
      update({ privateCaptions: !s.privateCaptions });
      return;
    }
    if (d.ui === "room-chat") {
      update({ privateChat: !s.privateChat });
      return;
    }
  }
  if (d.ui === "room-chat") {
    go(chat ? (cc ? "party-call" : "no-cc") : cc ? "room-chat" : "no-cc-chat");
    return;
  }
  if ("cc" in d || p === "cc") {
    update({ cc: !cc });
    go(chat ? (cc ? "no-cc-chat" : "room-chat") : cc ? "no-cc" : "party-call");
    return;
  }
  if (d.server) switchServer(servers[Number(d.server)] ?? label);
  if (d.presence) {
    update({ status: label });
    dismiss(id, go);
    return;
  }
  if (d.copy) {
    copy(d.copy);
    return;
  }
  if ("visit" in d) {
    update({ code: button.title.split("/").pop()?.replace("-", "") ?? "" });
    void checkInvite(go);
    return;
  }
  if ("newServer" in d) {
    const value = document
      .querySelector<HTMLInputElement>('[name="server-name"]')
      ?.value.trim();
    if (!value) {
      notify("서버 이름을 입력해 주세요.");
      return;
    }
    switchServer(value);
    go("party-board");
    return;
  }
  if (d.meaning) {
    go(d.meaning === "21:04:04" ? "my-meaning" : "meaning");
    return;
  }
  if (d.flag) {
    update({ requested: [...new Set([...s.requested, d.flag])] });
    notify("확인 요청을 보냈어요.");
    return;
  }
  if (d.record && id === "voice-ready") {
    go("voice-enroll");
    return;
  }
  if (d.record) {
    go("voice-ready");
    return;
  }
  const post = postRef(button);
  if (post && ("react" in d || d.msgAction || d.go === "thread")) {
    const row = button.closest<HTMLElement>("[data-post-id]")!;
    if ("react" in d) {
      const like = Array.from(row.querySelectorAll(".rx button")).find((el) =>
        el.textContent.includes("👍"),
      );
      reactTo(post.id, "👍", like?.getAttribute("aria-pressed") === "true");
      return;
    }
    if (d.msgAction === "edit" || d.msgAction === "delete") {
      if (row.dataset.sender === "me")
        update({
          editPost: { target: post, remove: d.msgAction === "delete" },
        });
      return;
    }
    startThread(post);
    go("thread");
    return;
  }
  if (d.msgAction === "reply" || d.go === "thread") {
    update({ thread: null });
    go("thread");
    return;
  }
  if (button.classList.contains("rev-original") && !button.closest(".sy-log")) {
    const on = button.closest(".rev-message")?.classList.toggle("reveal");
    button.setAttribute("aria-expanded", String(!!on));
    if (button.hasAttribute("aria-pressed"))
      button.setAttribute("aria-pressed", String(!!on));
    return;
  }
  if (p === "records") {
    if (needsTranscriptConsent()) {
      notify(
        "기록을 시작하려면 개인정보 설정에서 이 방의 대화 기록에 동의해 주세요.",
      );
      go("set-privacy");
      return;
    }
    if (!s.current) {
      notify("음성방에 먼저 입장해 주세요.");
      return;
    }
    go(
      s.record === "off"
        ? "rec-start"
        : s.record === "waiting"
          ? s.pendingConsent
          : "rec-live",
    );
    return;
  }
  if (p.startsWith("agree:")) {
    go(grantConsent(p.slice(6)));
    return;
  }
  if (p.startsWith("withdraw:") || p.startsWith("deny:")) {
    stopRecording();
    go("rec-refuse");
    return;
  }
  if (p === "later" && !addListener()) {
    notify("추가할 참여자가 없어요.");
    return;
  }
  if (p === "original") {
    const el = button.nextElementSibling;
    if (el) {
      el.toggleAttribute("hidden");
      button.setAttribute("aria-expanded", String(!el.hasAttribute("hidden")));
    }
    return;
  }
  if (p === "agent") {
    control("agent", go);
    return;
  }
  if (p === "reject-term") {
    button.closest(".pp-candidate")?.setAttribute("hidden", "");
    return;
  }

  if (p.startsWith("unblock:")) {
    go("friends");
    return;
  }
  if (p.startsWith("role:")) {
    go("roles");
    return;
  }
  if (p === "audio-help") {
    notify(
      "기기의 출력 장치와 볼륨을 확인해 주세요. 스피커 테스트는 시연 화면이에요.",
    );
    return;
  }
  if (p === "soundcheck") {
    notify("오디오 점검 시연 중이에요. 실제 소리는 재생하지 않아요.");
    return;
  }
  if (p === "sync" || p === "sync-retry") {
    notify("설정 동기화 완료 · 시연");
    return;
  }
  if (navigateTo[p]) {
    go(navigateTo[p]);
    return;
  }
  if (
    d.go === "home" &&
    (id === "voice-ready" || id === "voice-enroll") &&
    go.from === "set-myvoice"
  ) {
    go.back("set-myvoice");
    return;
  }
  if (d.go === "invite-active" && !s.inviteActive) {
    go("invite-ended");
    return;
  }
  if (d.go === "channel-settings" && id === "channel-create") {
    const root = button.closest('[role="dialog"]');
    const name = root
      ?.querySelector<HTMLInputElement>('[name="channel-name"]')
      ?.value.trim();
    const kind = root?.querySelector(
      '[role="radio"][aria-checked="true"] .str',
    )?.textContent;
    if (!name) {
      notify("채널 이름을 입력해 주세요.");
      return;
    }
    if (kind === "음성" || kind === "스테이지") {
      if (serverRooms(s).some((r) => r.name === name)) {
        notify("이미 있는 방 이름이에요.");
        return;
      }
      const roomId = Math.max(...s.rooms.map((r) => r.id)) + 1;
      update({
        rooms: [
          ...s.rooms,
          {
            id: roomId,
            server: s.server,
            name,
            capacity: kind === "음성" ? 8 : 50,
            stage: kind === "스테이지",
            members: [],
          },
        ],
        preview: roomId,
      });
      go("channel-voice");
      return;
    }
    if (kind === "텍스트") {
      if (s.channels.includes(name)) {
        notify("이미 있는 채팅방이에요.");
        return;
      }
      update({ channels: [...s.channels, name], channel: name });
      go("channel-text");
      return;
    }
  }
  if (d.go === "party-invite" && id === "party-confirm") {
    const form = document.querySelector<HTMLFormElement>("#party-form");
    if (form) {
      const dest = createParty(new FormData(form));
      if (dest) go(dest);
    }
    return;
  }
  if (d.go === "call-leave") {
    go(move(null));
    return;
  }
  if (d.join) {
    go(move(Number(d.join)));
    return;
  }
  if (
    id === "watch" &&
    d.go === "party-call" &&
    !button.classList.contains("corner-room") &&
    go.from
  ) {
    update({ sharing: false });
    go.back("party-call");
    return;
  }
  if (d.go === "party-call") {
    const active = s.rooms.find((r) => r.id === s.current);
    if (active) switchServer(active.server ?? servers[0]);
    if (active?.stage) {
      go("channel-stage");
      return;
    }
    if (id === "watch") update({ sharing: false });
    if (id === "call-fallback") update({ translated: true });
    if (s.current === null) {
      go(move(s.rooms.some((r) => r.id === s.preview) ? s.preview : 4));
      return;
    }
    go(s.cc ? "party-call" : "no-cc");
    return;
  }
  if (d.go === "watch" && id === "share-pick") {
    const sheet = button.closest('[role="dialog"]');
    const chosen =
      sheet?.querySelector("[role=radio][aria-checked=true] .sm")
        ?.textContent ?? "전체 화면";
    const options = sheet?.querySelectorAll(".seg [aria-pressed=true]");
    update({
      sharing: true,
      shareTitle:
        options?.[0]?.textContent.trim() === "전체 화면" ? "전체 화면" : chosen,
      shareQuality: options?.[1]?.textContent.trim() ?? "1080p",
      shareRate: options?.[2]?.textContent.trim() ?? "60",
    });
  }
  if (
    (id === "home" && d.go === "guest") ||
    d.go === "code-ok" ||
    (d.go === "code" && id === "login" && s.code)
  ) {
    void checkInvite(go);
    return;
  }
  if (d.go === "code" && id === "code-ok") update({ code: "" });
  if (d.room) update({ preview: Number(d.room) });
  const dest = byId.get(d.tab === "board" ? "party-board" : (d.go ?? ""));
  if (dest) {
    go(dest.id);
    return;
  }
  if (button.matches(".seg button[aria-pressed],.fb button[aria-pressed]")) {
    button.parentElement?.querySelectorAll("button").forEach((el) => {
      el.classList.toggle("on", el === button);
      el.setAttribute("aria-pressed", String(el === button));
    });
    if (d.pickgame)
      button
        .closest(".pg")
        ?.querySelectorAll<HTMLElement>("[data-directory]")
        .forEach((el) => {
          el.hidden =
            d.pickgame !== "-1" && el.dataset.directory !== d.pickgame;
        });
    return;
  }
  if (button.getAttribute("role") === "radio") {
    button.parentElement
      ?.querySelectorAll('[role="radio"]')
      .forEach((el) => el.setAttribute("aria-checked", String(el === button)));
    return;
  }
  if (
    button.hasAttribute("aria-checked") ||
    (button.hasAttribute("aria-pressed") &&
      !d.track &&
      !button.hasAttribute("data-ctl"))
  ) {
    const attr = button.hasAttribute("aria-checked")
      ? "aria-checked"
      : "aria-pressed";
    const enabled = button.getAttribute(attr) !== "true";
    button.setAttribute(attr, String(enabled));
    button.querySelector(".ck")?.classList.toggle("on", enabled);
    return;
  }
  if (label === "변경 저장" || label === "저장하기") {
    notify("변경 사항을 저장했어요. (시연)");
    return;
  }
  if (label === "초대") {
    notify("초대 전송 예시예요.");
    return;
  }
  if (label.includes("답글") && button.closest(".tx-list")) go("thread");
}
