const { app, BrowserWindow, powerMonitor } = require("electron");
const { join } = require("node:path");
const { existsSync } = require("node:fs");
const { pathToFileURL } = require("node:url");
const { paths, startEngine } = require("./engine.cjs");
const { openLab } = require("./lab.cjs");
const {
  DISCORD,
  discord,
  channel,
  allowed,
  isolated,
  limit,
  tabRequest,
} = require("./policy.cjs");

const page = pathToFileURL(join(__dirname, "panel.html")).href;

function attachSolo(isCalling, onChange) {
  let panel;
  let lab;
  let source;
  let engine;
  let phase = "idle";
  let epoch = 0;
  let reason = "";
  let selected = "";

  function alive(win) {
    return win && !win.isDestroyed() && !win.webContents.isDestroyed();
  }

  function send(data) {
    if (alive(panel) && panel.webContents.getURL() === page) {
      panel.webContents.send("solo:event", { ...data, epoch });
    }
  }

  function status() {
    return { kind: "state", phase, reason, epoch, calling: isCalling() };
  }

  function change(next, code = "") {
    phase = next;
    reason = code;
    send(status());
    onChange();
  }

  function stop(code = "") {
    if (alive(lab)) lab.destroy();
    epoch++;
    const old = source;
    source = undefined;
    selected = "";
    engine?.stop();
    engine = undefined;
    change("idle", code);
    // 로컬 통역이 끝나도 원음이 출력되는 순간이 없도록 음소거를 해제하지 않는다.
    if (alive(old)) old.destroy();
  }

  function safe() {
    return (
      !isCalling() &&
      alive(source) &&
      source.webContents.audioMuted &&
      channel(selected) &&
      source.webContents.getURL() === selected
    );
  }

  function openDiscord() {
    if (alive(lab)) return;
    if (isCalling()) return stop("GROUP");
    if (alive(source)) {
      source.show();
      source.focus();
      return;
    }
    const win = new BrowserWindow({
      width: 1050,
      height: 760,
      show: false,
      autoHideMenuBar: true,
      title: "Discord · PingPong 수신 전용",
      webPreferences: isolated(),
    });
    source = win;
    const web = win.webContents;
    web.audioMuted = true;
    // Electron 45는 탭 오디오 권한을 송신 창 세션에 묻는다.
    // 전용 창과 로컬 패널 사이에 발급된 일회성 요청만 받는다.
    let granted = false;
    limit(web, discord, (permission, details) => {
      if (
        granted ||
        phase !== "connecting" ||
        win !== source ||
        !safe() ||
        !alive(panel) ||
        panel.webContents.getURL() !== page ||
        !tabRequest(permission, details, selected)
      )
        return false;
      granted = true;
      return true;
    });
    change("select");
    function lost() {
      if (source === win) stop("SOURCE");
    }
    function check() {
      if (source !== win) return;
      const url = web.getURL();
      if (!web.audioMuted || !discord(url)) return lost();
      if (url === selected) return;
      if (engine) return lost();
      selected = url;
      epoch++;
      change(channel(url) ? "armed" : "select");
    }
    web.on("did-navigate", () => {
      // 같은 주소를 새로고침해도 이전 문서에 대한 동의는 만료된다.
      selected = "";
      check();
    });
    web.on("did-navigate-in-page", (_event, _url, main) => {
      if (main) check();
    });
    web.on("did-start-navigation", (_event, _url, inPlace, main) => {
      if (main && !inPlace && source === win && engine) lost();
    });
    web.on("page-title-updated", (event) => event.preventDefault());
    web.on("render-process-gone", () => {
      if (source === win) stop("CRASH");
    });
    win.once("closed", lost);
    win.on("unresponsive", () => {
      if (source === win) stop("HANG");
    });
    win.once("ready-to-show", () => {
      if (source === win) win.show();
    });
    void win.loadURL(DISCORD + "/app").catch((error) => {
      if (error.code !== "ERR_ABORTED") lost();
    });
  }

  function start(options) {
    if (engine) return;
    if (
      phase !== "armed" ||
      options?.epoch !== epoch ||
      !allowed(options) ||
      !safe()
    )
      return stop("ISOLATION");
    const id = ++epoch;
    change("loading");
    function output(event) {
      if (id !== epoch) return;
      if (!safe() || !alive(panel)) return stop("ISOLATION");
      if (event.kind === "ready") {
        change("connecting");
        const mediaId = source.webContents.getMediaSourceId(panel.webContents);
        if (!mediaId) return stop("ISOLATION");
        send({ kind: "capture", mediaId });
      } else send(event);
    }
    engine = startEngine(
      paths(app.isPackaged, process.resourcesPath),
      options.source,
      options.target,
      output,
      (code) => {
        if (id === epoch) stop(code);
      },
    );
  }

  function show() {
    if (alive(panel)) {
      if (panel.isMinimized()) panel.restore();
      panel.show();
      panel.focus();
      return;
    }
    const win = new BrowserWindow({
      width: 490,
      height: 680,
      minWidth: 390,
      minHeight: 540,
      show: false,
      autoHideMenuBar: true,
      title: "PingPong · 개인 통역",
      webPreferences: {
        ...isolated(),
        preload: join(__dirname, "preload.cjs"),
      },
    });
    panel = win;
    const web = win.webContents;
    limit(web, () => false);
    const trusted = (e) =>
      panel === win &&
      alive(win) &&
      e.sender === web &&
      e.senderFrame === web.mainFrame &&
      e.senderFrame?.url === page;

    web.ipc.handle("solo:state", (e) => (trusted(e) ? status() : null));
    web.ipc.on("solo:control", (e, command, data) => {
      if (!trusted(e)) return;
      try {
        if (
          command === "lab" &&
          phase === "idle" &&
          !isCalling() &&
          !alive(lab)
        )
          lab = openLab(
            panel,
            paths(app.isPackaged, process.resourcesPath, true),
          );
        if (command === "open") openDiscord();
        if (command === "start") start(data);
        // 시작을 누르자마자 중지하면 패널이 새 세대 번호를 받기 전일 수 있다.
        // 사용자의 중지는 항상 우선하고 이전 캡처의 비동기 오류만 거른다.
        if (
          command === "stop" &&
          (data?.code === "" || data?.epoch === epoch)
        ) {
          const codes = ["CAPTURE", "DEVICE", "VOICE", "AUDIO", "STALLED"];
          stop(codes.includes(data.code) ? data.code : "");
        }
      } catch {
        stop("SETUP");
      }
    });
    web.ipc.on("solo:frame", (e, id, frame) => {
      if (!trusted(e) || id !== epoch || !engine) return;
      if (!safe() || !["connecting", "live"].includes(phase))
        return stop("ISOLATION");
      if (phase === "connecting") change("live");
      engine.write(frame);
    });
    function lost() {
      if (panel !== win) return;
      panel = undefined;
      stop();
      if (alive(win)) win.destroy();
    }
    web.on("render-process-gone", lost);
    web.on("did-start-navigation", () => {
      if (panel === win && (source || alive(lab))) stop("SOURCE");
    });
    win.once("closed", lost);
    win.on("unresponsive", lost);
    win.once("ready-to-show", () => {
      if (alive(win)) win.show();
    });
    void win.loadURL(page).catch(lost);
  }

  function groupChanged() {
    if (isCalling() && (source || alive(lab))) stop("GROUP");
    else send(status());
  }
  function reset() {
    if (source || alive(lab)) stop("SOURCE");
  }
  function close() {
    stop();
    if (alive(panel)) panel.destroy();
  }
  for (const name of ["suspend", "lock-screen"])
    powerMonitor.on(name, () => {
      if (source || alive(lab)) stop("LOCK");
    });
  return {
    show,
    groupChanged,
    reset,
    close,
    menu() {
      if (
        app.isPackaged &&
        !existsSync(paths(true, process.resourcesPath).file)
      )
        return [];
      return [
        { label: "개인 통역", click: show },
        ...(source ? [{ label: "개인 통역 종료", click: () => stop() }] : []),
      ];
    },
  };
}

module.exports = { attachSolo };
