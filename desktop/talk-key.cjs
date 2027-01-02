const { ipcMain, powerMonitor } = require("electron");

const POLL_MS = 25;
// 웹은 0.5초 동안 신호가 없으면 마이크를 닫는다. 누르는 동안 100ms마다 다시 알린다.
const RENEW_POLLS = 4;

const WINDOWS = {
  PageUp: 0x21,
  PageDown: 0x22,
  End: 0x23,
  Home: 0x24,
  Insert: 0x2d,
  Delete: 0x2e,
};
// prettier-ignore
const MAC = {
  KeyA: 0, KeyS: 1, KeyD: 2, KeyF: 3, KeyH: 4, KeyG: 5, KeyZ: 6, KeyX: 7, KeyC: 8, KeyV: 9,
  KeyB: 11, KeyQ: 12, KeyW: 13, KeyE: 14, KeyR: 15, KeyY: 16, KeyT: 17, KeyO: 31, KeyU: 32,
  KeyI: 34, KeyP: 35, KeyL: 37, KeyJ: 38, KeyK: 40, KeyN: 45, KeyM: 46,
  Digit1: 18, Digit2: 19, Digit3: 20, Digit4: 21, Digit6: 22, Digit5: 23, Digit9: 25,
  Digit7: 26, Digit8: 28, Digit0: 29,
  F1: 122, F2: 120, F3: 99, F4: 118, F6: 97, F7: 98, F8: 100, F9: 101, F10: 109, F13: 105,
  F14: 107, F15: 113, F16: 106, F17: 64, F18: 79, F19: 80, F20: 90,
  Home: 115, PageUp: 116, Delete: 117, End: 119, PageDown: 121,
};

/** 웹이 보낸 키 이름을 운영체제의 키 번호로 바꾼다. 허용하지 않는 키는 undefined다. */
function keyNumber(platform, code) {
  if (typeof code !== "string") return undefined;
  if (platform === "darwin")
    return Object.hasOwn(MAC, code) ? MAC[code] : undefined;
  if (Object.hasOwn(WINDOWS, code)) return WINDOWS[code];
  const character = /^(?:Key([A-Z])|Digit(\d))$/.exec(code);
  if (character) return (character[1] ?? character[2]).charCodeAt(0);
  // F5·F11·F12는 브라우저가 쓰는 키라 웹에서도 고를 수 없다.
  const f = /^F([1-46-9]|10|1[3-9]|2[0-4])$/.exec(code);
  return f ? 0x6f + Number(f[1]) : undefined;
}

/** 키 하나가 지금 눌려 있는지 운영체제에 묻는 함수. 다른 입력은 받지 않는다. 쓸 수 없으면 null이다. */
function keyReader() {
  try {
    const koffi = require("koffi");
    if (process.platform === "win32") {
      const state = koffi
        .load("user32.dll")
        .func("int16_t __stdcall GetAsyncKeyState(int key)");
      // 최상위 비트가 지금 눌린 상태다.
      return (key) => state(key) < 0;
    }
    if (process.platform === "darwin") {
      const state = koffi
        .load(
          "/System/Library/Frameworks/CoreGraphics.framework/CoreGraphics",
        )
        .func("bool CGEventSourceKeyState(int32_t source, uint16_t key)");
      const HARDWARE = 1;
      return (key) => state(HARDWARE, key);
    }
  } catch (error) {
    console.warn("게임 중 말하기 키를 사용할 수 없습니다.", error.message);
  }
  return null;
}

/** 통화 중에만 웹이 고른 키 하나를 확인해 눌림 여부를 알린다. */
function attachTalkKey(win, valid, isCalling) {
  const web = win.webContents;
  const read = keyReader();
  let chosen;
  let timer;
  let locked = false;
  let armed = false;
  let held = false;
  let polls = 0;

  function send(down) {
    if (!web.isDestroyed()) web.send("talk-key", down);
  }
  // 이미 누르고 있던 키로 마이크가 열리지 않도록, 뗀 것을 본 다음의 누름부터 알린다.
  function rearm() {
    if (held) send(false);
    armed = held = false;
  }
  function stop() {
    clearInterval(timer);
    timer = undefined;
    rearm();
  }
  function poll(key) {
    if (!isCalling()) return stop();
    if (locked) return;
    const down = read(key);
    if (!armed) {
      armed = !down;
      return;
    }
    if (down !== held) polls = 0;
    if (down ? polls++ % RENEW_POLLS === 0 : held) send(down);
    held = down;
  }

  ipcMain.handle("talk-key", (event, code) => {
    if (!valid(event)) return false;
    const key = keyNumber(process.platform, code);
    // 웹에 문제가 생겨도 다른 앱을 쓰는 동안 키를 바꿔 가며 입력을 엿볼 수 없게 한다.
    const allowed = !chosen || code === chosen || win.isFocused();
    stop();
    if (!read || key === undefined || !allowed) return false;
    chosen = code;
    timer = setInterval(() => poll(key), POLL_MS);
    return true;
  });
  powerMonitor.on("lock-screen", () => {
    locked = true;
    rearm();
  });
  powerMonitor.on("unlock-screen", () => {
    locked = false;
  });
  powerMonitor.on("suspend", rearm);
  win.on("closed", stop);
}
module.exports = { attachTalkKey, keyNumber, keyReader };
