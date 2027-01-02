const { app, BrowserWindow, ipcMain, screen } = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const positionFile = () =>
  path.join(app.getPath("userData"), "overlay-position.json");
const defaultOpacity = 94;
const opacityLevels = [
  0,
  10,
  20,
  30,
  40,
  50,
  60,
  70,
  80,
  90,
  defaultOpacity,
  100,
];
const opacityFile = path.join(app.getPath("userData"), "overlay-opacity.json");
function readOpacity() {
  try {
    const value = JSON.parse(fs.readFileSync(opacityFile, "utf8"));
    if (opacityLevels.includes(value)) return value;
  } catch (error) {
    if (error.code !== "ENOENT")
      console.warn("오버레이 배경 불투명도 기본값을 사용합니다.");
  }
  return defaultOpacity;
}
let opacity = readOpacity();
const {
  fields,
  modes,
  restore,
  rowsForDisplay,
} = require("./overlay-options.cjs");
const optionsFile = path.join(app.getPath("userData"), "overlay-display.json");
let options = restore();
try {
  options = restore(JSON.parse(fs.readFileSync(optionsFile, "utf8")));
} catch (error) {
  if (error.code !== "ENOENT")
    console.warn("기본 오버레이 표시 설정을 사용합니다.");
}
const speakers = new Map();
let menuChanged = () => {};
function configure(value) {
  options = restore(value);
  render();
  setImmediate(menuChanged);
  try {
    fs.writeFileSync(optionsFile, JSON.stringify(options));
  } catch {
    console.warn("오버레이 표시 설정을 이번 실행에만 적용합니다.");
  }
}
function resetSpeakers() {
  for (const speaker of speakers.values()) clearTimeout(speaker.timer);
  speakers.clear();
}
function updateSpeakers(active) {
  for (const line of active) {
    const id = line[4];
    if (!id) continue;
    clearTimeout(speakers.get(id)?.timer);
    speakers.set(id, { line, active: true });
  }
  for (const [id, speaker] of speakers) {
    if (!speaker.active || active.some((line) => line[4] === id)) continue;
    speaker.active = false;
    speaker.timer = setTimeout(() => {
      speakers.delete(id);
      render();
    }, 800);
  }
}
const panel = { width: 324, height: 100 };
let preview = false,
  editing = false,
  editTimer,
  expiry,
  latest,
  enabled = false,
  drag;
function fit(rect) {
  const area = screen.getDisplayMatching(rect).workArea;
  const clamp = (v, start, space) =>
    Math.max(start, Math.min(v, start + space));
  return {
    ...rect,
    x: clamp(rect.x, area.x, area.width - rect.width),
    y: clamp(rect.y, area.y, area.height - rect.height),
  };
}
function initial() {
  const { width, height } = panel;
  const area = screen.getPrimaryDisplay().workArea;
  let point = { x: area.x + 24, y: area.y + area.height - height - 24 };
  try {
    const saved = JSON.parse(fs.readFileSync(positionFile(), "utf8"))?.caption;
    if (
      saved &&
      [saved.x, saved.y].every(
        (v) => Number.isInteger(v) && Math.abs(v) < 1000000,
      )
    )
      point = { x: saved.x, y: saved.y };
  } catch (error) {
    if (error.code !== "ENOENT")
      console.warn("오버레이 기본 위치를 사용합니다.");
  }
  return fit({ ...point, width, height });
}
function finish() {
  clearTimeout(editTimer);
  editing = preview;
  drag = null;
  const { view, height } = panel;
  if (!view || view.isDestroyed()) return;
  view.setIgnoreMouseEvents(true);
  const rect = fit(view.getBounds());
  view.setBounds(rect);
  const saved = { caption: { x: rect.x, y: rect.y + rect.height - height } };
  try {
    fs.writeFileSync(positionFile(), JSON.stringify(saved));
  } catch {
    console.warn("오버레이 위치를 저장하지 못했습니다.");
  }
  render();
}
function sender(event) {
  const { view } = panel;
  if (
    view &&
    !view.isDestroyed() &&
    event.sender === view.webContents &&
    event.senderFrame === view.webContents.mainFrame
  )
    return view;
}
function armTimer() {
  clearTimeout(editTimer);
  if (!preview) editTimer = setTimeout(finish, 30000);
}
ipcMain.on("overlay:drag", (event, phase, x, y) => {
  const view = sender(event);
  if (
    !editing ||
    !view ||
    ![x, y].every((v) => Number.isFinite(v) && Math.abs(v) < 1000000)
  )
    return;
  if (phase === "start") {
    const bounds = view.getBounds();
    drag = { view, dx: bounds.x - x, dy: bounds.y - y };
  } else if (drag?.view === view) {
    view.setPosition(Math.round(x + drag.dx), Math.round(y + drag.dy));
    if (phase === "end") {
      drag = null;
      view.setBounds(fit(view.getBounds()));
      resizeCaption();
      return finish();
    }
  }
  armTimer();
});
function resizeCaption() {
  const { view, contentHeight } = panel;
  if (!view || view.isDestroyed() || drag?.view === view || !contentHeight)
    return;
  const rect = view.getBounds();
  if (rect.height !== contentHeight)
    view.setBounds(
      fit({
        ...rect,
        y: rect.y + rect.height - contentHeight,
        height: contentHeight,
      }),
    );
}
ipcMain.on("overlay:height", (event, height) => {
  if (
    !panel.view ||
    sender(event) !== panel.view ||
    !Number.isInteger(height) ||
    height < 100 ||
    height > 560
  )
    return;
  panel.contentHeight = height;
  resizeCaption();
});
function create() {
  const view = new BrowserWindow({
    ...initial(),
    show: false,
    transparent: true,
    frame: false,
    focusable: false,
    acceptFirstMouse: true,
    skipTaskbar: true,
    resizable: false,
    hasShadow: false,
    webPreferences: {
      preload: path.join(__dirname, "display.cjs"),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  view.setIgnoreMouseEvents(true);
  view.setAlwaysOnTop(true, "screen-saver");
  view.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  view.webContents.on("will-navigate", (e) => e.preventDefault());
  view.webContents.once("did-stop-loading", render);
  const destroy = () => {
    if (!view.isDestroyed()) view.destroy();
  };
  view.webContents.once("render-process-gone", destroy);
  void view
    .loadFile(path.join(__dirname, "overlay.html"), { hash: "caption" })
    .catch(destroy);
  return view;
}
// A non-activating macOS panel may miss mouseMoved while another app has focus.
let hoverTimer;
function watchHover(view) {
  if (process.platform !== "darwin" || hoverTimer) return;
  let previous;
  hoverTimer = setInterval(() => {
    if (!editing || view.isDestroyed() || !view.isVisible()) {
      clearInterval(hoverTimer);
      hoverTimer = null;
      return;
    }
    if (drag) return;
    const point = screen.getCursorScreenPoint();
    const bounds = view.getBounds();
    const x = point.x - bounds.x,
      y = point.y - bounds.y;
    const inside = x >= 0 && x < bounds.width && y >= 0 && y < bounds.height;
    const next = inside ? [x, y] : [-1, -1];
    if (previous && previous[0] === next[0] && previous[1] === next[1]) return;
    previous = next;
    view.webContents.send("overlay:hover", ...next);
  }, 32);
}
let agentHint = "";
let hintTimer;
function agentStatus(status, ms) {
  clearTimeout(hintTimer);
  const messages = {
    ready: "명령을 말씀하세요",
    press: "말하기 키를 누른 채 명령을 말씀하세요",
    muted: "마이크가 꺼져 있어요",
    busy: "잠시 뒤에 다시 불러 주세요",
    failed: "에이전트에 연결할 수 없어요",
  };
  agentHint =
    typeof status === "string" && Object.hasOwn(messages, status)
      ? messages[status]
      : "";
  if (agentHint)
    hintTimer = setTimeout(
      () => agentStatus(null, 0),
      Number.isFinite(ms) ? Math.min(5000, Math.max(ms, 0)) : 0,
    );
  render();
}
function render() {
  const lines = rowsForDisplay(latest?.lines ?? [], speakers, options);
  if (agentHint && enabled && !editing) {
    if (lines.length >= 4) lines.shift();
    lines.push({
      name: "PingPong",
      translation: agentHint,
      source: "",
      avatar: false,
      active: false,
    });
  }
  const visible = (editing && !preview) || (enabled && lines.length > 0);
  if (!visible && (!panel.view || panel.view.isDestroyed())) return;
  if (!panel.view || panel.view.isDestroyed()) panel.view = create();
  const view = panel.view;
  if (view.webContents.isLoading()) return;
  if (editing) watchHover(view);
  view.setIgnoreMouseEvents(!editing);
  view.webContents.send("display", { editing, lines, opacity });
  if (!visible) view.hide();
  else if (!view.isVisible()) view.showInactive();
}
function clear() {
  clearTimeout(hintTimer);
  agentHint = "";
  clearInterval(hoverTimer);
  hoverTimer = null;
  clearTimeout(editTimer);
  clearTimeout(expiry);
  editing = false;
  drag = null;
  resetSpeakers();
  latest = null;
  if (panel.view && !panel.view.isDestroyed()) panel.view.destroy();
  panel.view = null;
  panel.contentHeight = null;
}
function avatarURL(value) {
  if (typeof value !== "string" || !value) return "";
  if (
    preview &&
    value.length < 8000000 &&
    /^data:image\/(png|jpeg|webp);base64,/.test(value)
  )
    return value;
  if (value.length > 2048) return "";
  try {
    const url = new URL(value, "https://ping-pong.tech");
    if (
      !url.username &&
      !url.password &&
      ["https://ping-pong.tech", "https://api.ping-pong.tech"].includes(
        url.origin,
      )
    )
      return url.href;
  } catch {}
  return "";
}
function update(data) {
  if (!Array.isArray(data?.lines)) return;
  const clean = (v, n) => (typeof v === "string" ? v.slice(0, n) : "");
  clearTimeout(expiry);
  if (data.status === "reconnecting") {
    resetSpeakers();
    latest = null;
    render();
    return;
  }
  const row = (line) => [
    clean(line?.[0], 30),
    clean(line?.[1], 180),
    clean(line?.[2], 180),
    avatarURL(line?.[3]),
    clean(line?.[4], 256),
  ];
  latest = { lines: data.lines.slice(-3).map(row) };
  updateSpeakers(
    Array.isArray(data.speakers) ? data.speakers.slice(0, 4).map(row) : [],
  );
  // 웹 상태 전달 중단 시 발화자와 자막을 함께 지운다.
  if (latest.lines.length || speakers.size)
    expiry = setTimeout(() => {
      resetSpeakers();
      latest = null;
      render();
    }, 6000);
  render();
}
const menu = [
  {
    label: "게임 오버레이",
    type: "checkbox",
    click: (item) => {
      enabled = item.checked;
      menu[0].checked = enabled;
      if (!enabled && editing) return finish();
      render();
    },
  },
  {
    label: "표시 모드",
    get submenu() {
      return [
        ...Object.entries(modes).map(([label, show]) => ({
          label,
          type: "checkbox",
          checked:
            show.length === options.show.length &&
            show.every((key) => options.show.includes(key)),
          click: () => configure({ show, activeOnly: false }),
        })),
        { type: "separator" },
        ...Object.entries(fields).map(([key, label]) => {
          const checked = options.show.includes(key);
          return {
            label,
            type: "checkbox",
            checked,
            enabled: !checked || options.show.length > 1,
            click: () =>
              configure({
                ...options,
                show: checked
                  ? options.show.filter((k) => k !== key)
                  : [...options.show, key],
              }),
          };
        }),
        { type: "separator" },
        {
          label: "말할 때만 표시",
          type: "checkbox",
          checked: options.activeOnly,
          click: () =>
            configure({ ...options, activeOnly: !options.activeOnly }),
        },
      ];
    },
  },
  {
    label: "오버레이 위치 조정",
    click: () => {
      editing = true;
      armTimer();
      render();
    },
  },
  {
    label: "배경 불투명도",
    get submenu() {
      return opacityLevels.map((value) => ({
        label: value === defaultOpacity ? value + "% (기본)" : value + "%",
        type: "radio",
        checked: value === opacity,
        click() {
          opacity = value;
          render();
          try {
            fs.writeFileSync(opacityFile, JSON.stringify(value));
          } catch {
            console.warn(
              "배경 불투명도를 저장하지 못해 이번 실행에만 적용합니다.",
            );
          }
        },
      }));
    },
  },
];
module.exports = {
  agentStatus,
  toggle() {
    menu[0].click({ checked: !enabled });
    menuChanged();
  },
  clear,
  update,
  menu,
  onMenuChanged(callback) {
    menuChanged = callback;
  },
  startPreview() {
    preview = true;
    menu[2].click();
  },
};
