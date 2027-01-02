const actions = ["agent", "mic", "listen", "translate", "overlay"];
const allowed =
  /^(?:(?:CommandOrControl\+|Alt\+)(?:Shift\+)?[A-Z0-9]|F(?:[1-46-9]|10|1[3-9]|20))$/;
const reserved =
  /^(?:CommandOrControl\+(?:Shift\+)?[ABCFILNPRSTVWXYZ]|Alt\+(?:Shift\+)?[FS])$/;

// 매번 등록한 키만 해제한다. 하나가 실패해도 다른 기능의 단축키를 건드리지 않는다.
function bindings(api, send, isDown) {
  const live = new Map();
  const held = new Map();
  function drop(key) {
    api.unregister(key);
    clearInterval(held.get(key));
    held.delete(key);
    live.delete(key);
  }
  function press(key) {
    if (!live.has(key) || held.has(key)) return;
    // 운영체제의 키 반복 알림은 같은 누름이다. PP-86의 키 상태 조회를 공유한다.
    const timer = setInterval(() => {
      if (isDown(key)) return;
      clearInterval(timer);
      held.delete(key);
    }, 35);
    held.set(key, timer);
    send(live.get(key), key);
  }
  function apply(keys, active, strict) {
    const next = new Map();
    for (const id of actions) {
      const key = keys?.[id];
      if (key === "") continue;
      if (
        typeof key !== "string" ||
        !allowed.test(key) ||
        reserved.test(key) ||
        next.has(key)
      )
        return [id];
      next.set(key, id);
    }
    const failed = [];
    const added = [];
    for (const [key, id] of next) {
      if (live.has(key)) continue;
      try {
        if (api.register(key, () => press(key))) {
          added.push(key);
          continue;
        }
      } catch {
        // 운영체제가 거절한 조합은 기존 설정을 보존한다.
      }
      failed.push(id);
      next.delete(key);
    }
    // 복원 때 이미 실패한 다른 키가 있어도 한 항목씩 복구할 수 있어야 한다.
    const rejected =
      strict === true ? failed : failed.filter((id) => id === strict);
    if (!active || rejected.length) {
      for (const key of added) api.unregister(key);
      if (!active) clear();
      return strict ? rejected : failed;
    }
    for (const key of live.keys()) if (!next.has(key)) drop(key);
    for (const [key, id] of next) live.set(key, id);
    return strict ? rejected : failed;
  }
  function clear() {
    for (const key of live.keys()) drop(key);
  }
  return { apply, clear };
}

function attachShortcuts(win, valid, calling) {
  const { globalShortcut, ipcMain, powerMonitor, app } = require("electron");
  const { keyNumber, keyReader } = require("./talk-key.cjs");
  const read = keyReader();
  const web = win.webContents;
  let locked = false;
  const keys = bindings(
    globalShortcut,
    (id, key) => {
      if (!locked && calling() && !web.isDestroyed())
        web.send("shortcut", id, key);
    },
    (key) => {
      const base = key.split("+").at(-1);
      const code =
        base.length === 1 ? (/\d/.test(base) ? "Digit" : "Key") + base : base;
      const number = keyNumber(process.platform, code);
      return number !== undefined && read?.(number);
    },
  );
  ipcMain.handle("shortcuts", (event, values, strict) => {
    if (!valid(event) || !read || (strict && !win.isFocused())) return actions;
    if (!values) {
      keys.clear();
      return [];
    }
    if (!calling() && !strict) {
      keys.clear();
      return [];
    }
    if (strict && strict !== true && !actions.includes(strict)) return actions;
    return keys.apply(values, calling(), strict);
  });
  ipcMain.on("agent-status", (event, status, ms) => {
    if (valid(event) && calling())
      require("./overlay.cjs").agentStatus(status, ms);
  });
  ipcMain.on("toggle-overlay", (event) => {
    if (valid(event) && calling()) require("./overlay.cjs").toggle();
  });
  powerMonitor.on("lock-screen", () => {
    locked = true;
  });
  powerMonitor.on("unlock-screen", () => {
    locked = false;
  });
  web.on("did-start-navigation", (_, _url, inPlace, main) => {
    if (main && !inPlace) keys.clear();
  });
  web.on("render-process-gone", keys.clear);
  win.on("closed", keys.clear);
  app.on("will-quit", keys.clear);
  return keys;
}
module.exports = { bindings, attachShortcuts };
