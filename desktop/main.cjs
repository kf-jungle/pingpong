const overlay = require("./overlay.cjs");
const {
  app,
  BrowserWindow,
  Menu,
  Tray,
  nativeImage,
  dialog,
  ipcMain,
  systemPreferences,
} = require("electron");
const path = require("node:path");
const { home, trusted, microphone, notifications } = require("./policy.cjs");
const { attachSolo } = require("./solo/host.cjs");
const game =
  process.argv.includes("--game") ||
  (app.isPackaged &&
    require("./package.json").gamePreview &&
    !process.argv.includes("--party") &&
    !process.argv.includes("--solo"));
const standalone =
  game ||
  process.argv.includes("--solo") ||
  (app.isPackaged &&
    require("./package.json").soloPreview &&
    !process.argv.includes("--party"));
let win,
  tray,
  solo,
  calling = false,
  quitting = false,
  notified = false;
function show() {
  if (standalone) return solo?.show();
  if (!win || win.isDestroyed()) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}
function valid(event) {
  return (
    !win.isDestroyed() &&
    event.sender === win.webContents &&
    event.senderFrame === win.webContents.mainFrame &&
    trusted(event.senderFrame?.url)
  );
}
function start() {
  win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 800,
    minHeight: 560,
    title: "PingPong",
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });
  const web = win.webContents;
  web.setWindowOpenHandler(() => ({ action: "deny" }));
  for (const key of ["will-navigate", "will-redirect"])
    web.on(key, (e, url) => {
      if (!trusted(url)) e.preventDefault();
    });
  web.session.setPermissionCheckHandler(
    (wc, permission, origin, details) =>
      wc === web &&
      trusted(origin) &&
      (permission === "notifications" ||
        (permission === "media" && details.mediaType === "audio")),
  );
  web.session.setPermissionRequestHandler(
    async (wc, permission, done, details) => {
      if (wc === web && notifications(permission, details)) return done(true);
      if (wc !== web || !microphone(permission, details)) return done(false);
      try {
        done(
          process.platform !== "darwin" ||
            (await systemPreferences.askForMediaAccess("microphone")),
        );
      } catch {
        done(false);
      }
    },
  );
  const shortcuts = require("./shortcuts.cjs").attachShortcuts(
    win,
    valid,
    () => calling,
  );
  ipcMain.on("call", (e, on) => {
    if (valid(e)) {
      calling = on === true;
      solo.groupChanged();
      if (!calling) {
        shortcuts.clear();
        overlay.clear();
      }
    }
  });
  require("./talk-key.cjs").attachTalkKey(win, valid, () => calling);
  const icon = nativeImage
    .createFromPath(path.join(__dirname, "tray.png"))
    .resize({ width: 18, height: 18 });
  tray = new Tray(icon);
  tray.setToolTip("PingPong");
  solo = attachSolo(() => calling, refreshMenu);
  const items = require("./overlay-host.cjs").attachOverlay(
    web,
    () => calling,
    refreshMenu,
  );
  function refreshMenu() {
    if (tray.isDestroyed()) return;
    tray.setContextMenu(
      Menu.buildFromTemplate([
        ...items,
        ...solo.menu(),
        { label: "PingPong 열기", click: show },
        { label: "PingPong 종료", click: () => app.quit() },
      ]),
    );
  }
  refreshMenu();
  tray.on("click", show);
  win.on("closed", () => {
    solo.close();
    overlay.clear();
  });
  win.on("close", (e) => {
    if (quitting || !calling) return;
    e.preventDefault();
    if (!notified) {
      notified = true;
      dialog.showMessageBoxSync(win, {
        message: "창을 닫아도 통화가 계속됩니다.",
        detail:
          "마이크 상태가 유지됩니다. 트레이에서 PingPong을 열거나 종료할 수 있습니다.",
        buttons: ["확인"],
      });
    }
    win.hide();
  });
  web.on("did-start-navigation", (_, url, inPlace, main) => {
    if (main && !inPlace) {
      calling = false;
      solo.reset();
      solo.groupChanged();
      overlay.clear();
    }
  });
  web.on("render-process-gone", () => {
    calling = false;
    solo.reset();
    solo.groupChanged();
    overlay.clear();
    show();
    if (!quitting) void load();
  });
  async function load() {
    try {
      await win.loadURL(home);
    } catch (error) {
      if (quitting || win.isDestroyed() || error.code === "ERR_ABORTED") return;
      show();
      const { response } = await dialog.showMessageBox(win, {
        message: "PingPong에 연결하지 못했습니다.",
        buttons: ["다시 시도", "종료"],
        cancelId: 1,
      });
      if (response === 0) void load();
      else app.quit();
    }
  }
  void load();
}
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", show);
  app.on("activate", show);
  app.on("before-quit", () => {
    quitting = true;
    solo?.close();
  });
  app.on("window-all-closed", () => app.quit());
  app.whenReady().then(() => {
    if (game) {
      solo = require("./solo/game-host.cjs").openGame();
    } else if (standalone) {
      solo = attachSolo(
        () => false,
        () => {},
      );
      solo.show();
    } else start();
  });
}
