import { create } from "zustand";
import { holdTalk, useAudio } from "./audioSettings";

// 누르고 있다는 신호가 이 시간 동안 오지 않으면 마이크가 스스로 닫힌다. 앱이나 화면이 멈춰도 열린 채 남지 않는다.
const HOLD_SECONDS = 0.5;
const RENEW_MS = 100;
// 떼는 순간 끊으면 "들어가지 마"의 마지막 글자가 잘려 통역한 뜻이 반대가 될 수 있다.
const RELEASE_SECONDS = 0.2;

export const useTalkKey = create<{
  pressed: boolean;
  /** 앱이 다른 창이 앞에 있을 때의 키 확인을 거절했는지 */
  unsupported: boolean;
}>(() => ({ pressed: false, unsupported: false }));

/** 키가 동작하는 범위. 설정 화면의 안내에 쓴다. */
export function talkKeyScope(unsupported: boolean) {
  const app = window.pingpongDesktop;
  if (!app) return "browser";
  if (!app.watchKey) return "oldApp";
  return unsupported ? "window" : "anywhere";
}

export function talkKeyLabel(code: string) {
  return code.replace(/^(Key|Digit)/, "").replace(/^Page/, "Page ");
}

let expiry: ReturnType<typeof setTimeout> | undefined;
function press() {
  holdTalk(HOLD_SECONDS);
  clearTimeout(expiry);
  expiry = setTimeout(() => release(0), HOLD_SECONDS * 1000);
  if (!useTalkKey.getState().pressed) useTalkKey.setState({ pressed: true });
}
function release(seconds: number) {
  clearTimeout(expiry);
  const { pressed } = useTalkKey.getState();
  // 이미 닫은 뒤에 온 떼기 신호가 마이크를 다시 열지 않게 한다.
  if (seconds && !pressed) return;
  holdTalk(seconds);
  if (!pressed) return;
  useTalkKey.setState({ pressed: false });
}

/** PingPong 입력칸에 글을 쓰는 중에는 글자나 커서를 움직이는 키로 말하지 않는다. */
function typing(code: string) {
  return (
    !/^(F\d+|Insert|Page(Up|Down))$/.test(code) &&
    document.hasFocus() &&
    !!document.activeElement?.closest(
      "input,textarea,select,[contenteditable=true]",
    )
  );
}

function watchWindow(code: string) {
  let timer: ReturnType<typeof setInterval> | undefined;
  function end(seconds: number) {
    clearInterval(timer);
    release(seconds);
  }
  // 창을 벗어나면 키를 떼도 알 수 없으므로 바로 닫는다.
  const cut = () => end(0);
  const hide = () => document.hidden && cut();
  function down(event: KeyboardEvent) {
    // Mac 브라우저는 Command를 함께 누르면 다른 키를 뗀 것을 알려 주지 않을 수 있다.
    if (event.key === "Meta") return cut();
    if (event.code !== code || event.isComposing || typing(code)) return;
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    event.preventDefault();
    // 닫힌 뒤에도 계속 누르고 있으면 반복 입력만 온다. 새로 눌러야 열린다.
    if (event.repeat) return;
    press();
    clearInterval(timer);
    timer = setInterval(
      () => (document.hasFocus() ? press() : cut()),
      RENEW_MS,
    );
  }
  function up(event: KeyboardEvent) {
    if (event.code === code) end(RELEASE_SECONDS);
  }
  const focus = () => {
    if (typing(code)) cut();
  };
  window.addEventListener("focusin", focus);
  window.addEventListener("keydown", down, true);
  window.addEventListener("keyup", up, true);
  window.addEventListener("blur", cut);
  window.addEventListener("pagehide", cut);
  document.addEventListener("visibilitychange", hide);
  return () => {
    cut();
    window.removeEventListener("focusin", focus);
    window.removeEventListener("keydown", down, true);
    window.removeEventListener("keyup", up, true);
    window.removeEventListener("blur", cut);
    window.removeEventListener("pagehide", cut);
    document.removeEventListener("visibilitychange", hide);
  };
}

function watchKey(code: string) {
  const app = window.pingpongDesktop;
  if (!app?.watchKey || !app.onKey) return watchWindow(code);
  let stopped = false;
  let stopWindow: (() => void) | undefined;
  let held = false;
  let ignored = false;
  function focus() {
    if (held && !ignored && typing(code)) {
      ignored = true;
      release(0);
    }
  }
  window.addEventListener("focusin", focus);
  app.onKey((down) => {
    if (stopped || stopWindow) return;
    if (!down) {
      held = false;
      release(RELEASE_SECONDS);
      return;
    }
    // 누른 채 입력칸으로 돌아오면 새로 누르기 전까지 다시 열지 않는다.
    if (!held) ignored = false;
    held = true;
    focus();
    if (!ignored) press();
  });
  void app
    .watchKey(code)
    .catch(() => false)
    .then((supported) => {
      if (stopped) return;
      useTalkKey.setState({ unsupported: !supported });
      if (!supported) stopWindow = watchWindow(code);
    });
  return () => {
    stopped = true;
    window.removeEventListener("focusin", focus);
    stopWindow?.();
    release(0);
    void app.watchKey?.(null).catch(() => false);
  };
}

let picking = false;
export function pauseTalkKey(value: boolean) {
  picking = value;
  sync();
}
let sending = false;
let watching = "";
let stop = () => {};
function sync() {
  const { transmit, talkKey } = useAudio.getState();
  const code = !picking && sending && transmit === "press" ? talkKey : "";
  if (code === watching) return;
  stop();
  watching = code;
  stop = code ? watchKey(code) : () => {};
}
useAudio.subscribe(sync);

/** 통화에 연결되고 마이크가 켜져 있는 동안에만 키를 확인한다. */
export function listenForTalkKey(on: boolean) {
  sending = on;
  sync();
}
