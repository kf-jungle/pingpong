const { test } = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { pathToFileURL } = require("node:url");
const { EventEmitter } = require("node:events");
const { PassThrough } = require("node:stream");

test("동의한 게임 입력과 헤드셋만 엔진에 넘기고 화면 잠금 시 중지한다", () => {
  const ipcMain = new EventEmitter(),
    powerMonitor = new EventEmitter();
  const win = new EventEmitter(),
    web = new EventEmitter(),
    jobs = [];
  const folder = join(__dirname, "solo");
  Object.assign(web, {
    mainFrame: {},
    getURL: () => pathToFileURL(join(folder, "game.html")).href,
    isDestroyed: () => false,
    send: () => {},
  });
  Object.assign(win, {
    webContents: web,
    isDestroyed: () => false,
    isFocused: () => true,
    loadFile: () => {},
  });
  const electron = {
    app: { isPackaged: false },
    BrowserWindow: class {
      constructor() {
        return win;
      }
    },
    ipcMain,
    powerMonitor,
    Menu: { setApplicationMenu() {} },
  };
  function spawn() {
    const child = Object.assign(new EventEmitter(), {
      stdin: new PassThrough(),
      stdout: new PassThrough(),
      kill() {
        this.killed = true;
      },
    });
    jobs.push(child);
    return child;
  }
  const module = { exports: {} };
  vm.runInNewContext(readFileSync(join(folder, "game-host.cjs"), "utf8"), {
    module,
    __dirname: folder,
    process: { platform: "win32" },
    setTimeout,
    clearTimeout,
    require(name) {
      if (name === "electron") return electron;
      if (name === "node:child_process") return { spawn };
      if (name === "./policy.cjs")
        return { isolated: () => ({}), limit: () => {} };
      if (name === "./engine.cjs") return require("./solo/engine.cjs");
      return require(name);
    },
  });
  const host = module.exports.openGame();
  const send = (cfg) =>
    ipcMain.emit(
      "game:request",
      { sender: web, senderFrame: web.mainFrame },
      cfg,
    );
  const emit = (data) => jobs.at(-1).stdout.write(JSON.stringify(data) + "\n");
  try {
    send({ kind: "devices" });
    emit({
      kind: "devices",
      inputs: [{ index: 0, name: "BlackHole 2ch" }],
      outputs: [{ index: 1, name: "Headset" }],
    });
    const base = {
      kind: "start",
      mode: "live",
      source: "zh",
      preset: "dpdf",
      volume: 0.5,
      input: 0,
      output: 1,
      consent: true,
      suppression: 0.7,
      voice_gain: 0.8,
    };
    for (const overrides of [
      { consent: false },
      { input: 2 },
      { output: 0 },
      { mode: "file" },
      { mode: "discord" },
      { preset: "discord" },
      { mode: "discord", preset: "discord", consent: false },
      { suppression: 1.1 },
      { voice_gain: -1 },
    ])
      send({ ...base, ...overrides });
    assert.equal(jobs.length, 1);
    send({ ...base, mic: 2, send_to: 3 });
    const listen = jobs.at(-1);
    const config = JSON.parse(listen.stdin.read().toString());
    assert.deepEqual(config, {
      kind: "start",
      source: "zh",
      preset: "dpdf",
      consent: true,
      volume: 0.5,
      input: { index: 0, name: "BlackHole 2ch" },
      output: { index: 1, name: "Headset" },
      suppression: 0.7,
      voice_gain: 0.8,
      spoken: false,
      path: null,
    });
    emit({ kind: "running" });
    send({ kind: "ptt", action: "down" });
    assert.equal(listen.stdin.read(), null);
    powerMonitor.emit("lock-screen");
    assert.equal(listen.killed, true);
    send({
      ...base,
      mode: "discord",
      preset: "discord",
      volume: 0,
      spoken: true,
    });
    const discord = JSON.parse(jobs.at(-1).stdin.read().toString());
    assert.deepEqual(discord, {
      ...config,
      preset: "discord",
      spoken: true,
      volume: 0,
    });
    assert.equal(jobs.length, 3);
    send({ kind: "stop" });
    assert.equal(jobs.at(-1).killed, true);
  } finally {
    host.close();
  }
});
