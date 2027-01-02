const {
  app,
  BrowserWindow,
  ipcMain,
  dialog,
  powerMonitor,
  Menu,
} = require("electron");
const { spawn } = require("node:child_process");
const { basename, dirname, join } = require("node:path");
const { lstatSync } = require("node:fs");
const { pathToFileURL } = require("node:url");
const { isolated, limit } = require("./policy.cjs");
const { options, paths } = require("./engine.cjs");

function openGame() {
  const html = join(__dirname, "game.html");
  const win = new BrowserWindow({
    width: 580,
    height: 797,
    minWidth: 450,
    minHeight: 580,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: "#ffffff",
    title: "PingPong · 게임 통역",
    webPreferences: {
      ...isolated(),
      preload: join(__dirname, "game-preload.cjs"),
    },
  });
  Menu.setApplicationMenu(null);
  const web = win.webContents;
  limit(web, () => false);
  let child = null,
    closing = null,
    responsive = true,
    timer,
    devices = null,
    file = null,
    choosing = false;
  function send(data) {
    if (!web.isDestroyed()) web.send("game:update", data);
  }
  let original;
  function compact(on) {
    if (win.isDestroyed()) return;
    if (on && !original) {
      original = win.getBounds();
      win.setMinimumSize(390, 320);
      win.setSize(450, 410);
      win.setAlwaysOnTop(true);
    } else if (!on && original) {
      win.setAlwaysOnTop(false);
      win.setMinimumSize(450, 580);
      win.setBounds(original);
      original = null;
    }
  }
  function close(result = null) {
    compact(false);
    clearTimeout(timer);
    if (!child) {
      if (result) send(result);
      return;
    }
    // 종료 요청 이후에도 close 전까지는 장치와 표준 입출력을 사용 중일 수 있다.
    if (closing) {
      closing.rescan = false;
      closing.result = result;
      return;
    }
    closing = { result };
    child.stdin.destroy();
    child.kill("SIGKILL");
  }
  function stop() {
    close({ kind: "stopped" });
  }
  function fail(code = "ENGINE") {
    close({ kind: "error", code });
  }
  function run(config) {
    const { file: bin, args } = paths(app.isPackaged, process.resourcesPath);
    if (!app.isPackaged) args[1] = join(__dirname, "entry.py");
    args.splice(-1, 0, "--game");
    const job = spawn(bin, args, options());
    child = job;
    function error() {
      if (child === job && !closing) fail();
    }
    function arm(ms) {
      clearTimeout(timer);
      timer = setTimeout(error, ms);
    }
    arm(120000);
    for (const stream of [job, job.stdin, job.stdout])
      stream.on("error", error);
    job.once("close", () => {
      clearTimeout(timer);
      child = null;
      const result = closing
        ? closing.result
        : { kind: "error", code: "ENGINE" };
      const rescan = closing?.rescan;
      closing = null;
      if (rescan && responsive && !web.isDestroyed()) {
        devices = null;
        return run({ kind: "devices" });
      }
      if (result?.kind === "devices") devices = result;
      if (result) send(result);
      compact(false);
    });
    let buffer = "";
    job.stdout.setEncoding("utf8");
    job.stdout.on("data", (chunk) => {
      if (child !== job || closing) return;
      buffer += chunk;
      const lines = buffer.split("\n");
      buffer = lines.pop();
      if (buffer.length > 32768) return error();
      for (const line of lines) {
        if (child !== job || closing) return;
        try {
          const data = JSON.parse(line);
          if (data.kind === "devices" && config.kind === "devices") {
            return close(data);
          } else if (data.kind === "error" || data.kind === "finished") {
            return close(data);
          } else if (
            ["running", "level", "caption", "skip"].includes(data.kind) &&
            config.kind === "start"
          ) {
            arm(6000);
          } else return error();
          send(data);
        } catch {
          return error();
        }
      }
    });
    job.stdin.write(JSON.stringify(config) + "\n");
  }
  function show() {
    if (win.isDestroyed()) return;
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  }
  function pick(path) {
    if (
      !path ||
      !lstatSync(path).isFile() ||
      !path.toLowerCase().endsWith(".wav")
    )
      return;
    file = path;
    send({ kind: "file", name: basename(path) });
  }
  async function request(event, config) {
    if (
      event.sender !== web ||
      event.senderFrame !== web.mainFrame ||
      web.getURL() !== pathToFileURL(html).href
    )
      return;
    if (config?.kind === "stop") return stop();
    if (!responsive) return;
    if (closing) {
      // 새로고침한 문서의 장치 조회만 미룬다. 수신 시작 요청은 재사용하지 않는다.
      if (!closing.result && config?.kind === "devices") closing.rescan = true;
      return;
    }
    if (config?.kind === "compact" && child) return compact(config.on === true);
    if (child || choosing) return;
    if (config?.kind === "devices") {
      devices = null;
      return run({ kind: "devices" });
    }
    if (config?.kind === "pick") {
      choosing = true;
      try {
        const result = await dialog.showOpenDialog(win, {
          properties: ["openFile"],
          filters: [
            { name: "48 kHz · 16 bit · 스테레오", extensions: ["wav"] },
          ],
        });
        if (!result.canceled) pick(result.filePaths[0]);
      } catch {
        fail("FILE");
      } finally {
        choosing = false;
      }
      return;
    }
    const { mode, source, preset, volume, consent, spoken } = config || {};
    const suppression = config?.suppression ?? 1,
      voiceGain = config?.voice_gain ?? 1;
    const output = devices?.outputs.find((d) => d.index === config?.output);
    const input = devices?.inputs.find((d) => d.index === config?.input);
    if (
      config?.kind !== "start" ||
      consent !== true ||
      !["auto", "zh", "en"].includes(source) ||
      !(mode === "discord"
        ? preset === "discord"
        : ["dpdf", "bandit80"].includes(preset)) ||
      ![suppression, voiceGain].every(
        (x) => Number.isFinite(x) && x >= 0 && x <= 1,
      ) ||
      !Number.isFinite(volume) ||
      volume < 0 ||
      volume > 1 ||
      !output ||
      !(
        (["live", "discord"].includes(mode) && input) ||
        (mode === "file" && file)
      )
    )
      return fail("DEVICE");
    run({
      kind: "start",
      source,
      preset,
      consent,
      output,
      volume,
      suppression,
      voice_gain: voiceGain,
      spoken: spoken === true,
      input: mode === "file" ? null : input,
      path: mode === "file" ? file : null,
    });
  }
  ipcMain.on("game:request", request);
  for (const name of ["suspend", "lock-screen"]) powerMonitor.on(name, stop);
  win.on("unresponsive", () => {
    responsive = false;
    stop();
  });
  win.on("responsive", () => {
    responsive = true;
  });
  web.on("did-start-loading", () => close());
  web.once("did-finish-load", () => {
    if (app.isPackaged) {
      const base =
        process.platform === "darwin"
          ? join(dirname(process.execPath), "../../..")
          : dirname(process.execPath);
      try {
        pick(join(base, "game-demo.wav"));
      } catch {
        /* 동봉한 개인 녹음은 선택 사항이다. */
      }
    }
    show();
  });
  web.on("render-process-gone", () => {
    close();
    app.quit();
  });
  win.once("closed", () => {
    close();
    ipcMain.off("game:request", request);
    for (const name of ["suspend", "lock-screen"]) powerMonitor.off(name, stop);
    app.quit();
  });
  void win.loadFile(html);
  return { show, close };
}
module.exports = { openGame };
