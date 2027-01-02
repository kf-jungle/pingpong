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
    updates = [],
    jobs = [];
  const folder = join(__dirname, "solo");
  Object.assign(web, {
    mainFrame: {},
    getURL: () => pathToFileURL(join(folder, "game.html")).href,
    isDestroyed: () => false,
    send: (_, data) => updates.push(data.kind),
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
    jobs[0].emit("close");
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
    send(base);
    assert.equal(jobs.length, 2);
    assert.equal(updates.at(-1), "running");
    emit({ kind: "caption", text: "늦은 자막" });
    listen.emit("exit");
    assert.equal(updates.at(-1), "running");
    listen.emit("close");
    assert.equal(updates.at(-1), "stopped");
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
    win.emit("unresponsive");
    assert.equal(jobs.at(-1).killed, true);
    jobs.at(-1).emit("close");
    assert.equal(updates.at(-1), "stopped");
    send(base);
    assert.equal(jobs.length, 3);
    win.emit("responsive");
    send(base);
    assert.equal(jobs.length, 4);
    send({ kind: "stop" });
    send({ kind: "stop" });
    send(base);
    assert.equal(jobs.length, 4);
    assert.equal(jobs.at(-1).killed, true);
    jobs.at(-1).emit("close");
    send(base);
    emit({ kind: "error", code: "ENGINE" });
    send(base);
    assert.equal(jobs.length, 5);
    jobs.at(-1).emit("close");
    assert.equal(updates.at(-1), "error");
    send(base);
    emit({ kind: "finished" });
    send(base);
    assert.equal(jobs.length, 6);
    jobs.at(-1).emit("close");
    assert.equal(updates.at(-1), "finished");
    send(base);
    web.emit("did-start-loading");
    send({ kind: "devices" });
    assert.equal(jobs.length, 7);
    jobs.at(-1).emit("close");
    assert.equal(jobs.length, 8);
    assert.equal(JSON.parse(jobs.at(-1).stdin.read().toString()).kind, "devices");
    jobs.at(-1).emit("close");
    assert.equal(updates.at(-1), "error");
  } finally {
    host.close();
  }
});

test("대기 발화를 버려도 재생 중인 자막과 지연은 유지하고 다음 실패는 지운다", () => {
  const fields = new Map();
  function field(id) {
    if (!fields.has(id))
      fields.set(id, {
        textContent: "",
        selectedOptions: [{ text: "" }],
        replaceChildren() {},
        setAttribute() {},
        querySelector: () => ({}),
        focus() {},
      });
    return fields.get(id);
  }
  let emit;
  vm.runInNewContext(readFileSync(join(__dirname, "solo/game.js"), "utf8"), {
    document: {
      getElementById: field,
      addEventListener() {},
      body: { dataset: {}, classList: { remove() {} } },
    },
    window: { game: { request() {}, subscribe: (fn) => (emit = fn) } },
  });
  field("start").disabled = false;
  field("start").onclick();
  emit({ kind: "running" });
  emit({ kind: "caption", text: "첫째", lag: 250 });
  emit({ kind: "skip", code: "LATE", keepCaption: true });
  assert.equal(field("caption").textContent, "첫째");
  assert.match(field("lag").textContent, /250ms/);
  assert.match(field("skips").textContent, /1건/);
  emit({ kind: "skip", code: "TRANSLATION" });
  assert.equal(field("caption").textContent, "");
  assert.equal(field("lag").textContent, "");
  assert.match(field("skips").textContent, /2건/);
  emit({ kind: "caption", text: "다음", lag: 400 });
  assert.equal(field("caption").textContent, "다음");
  assert.match(field("lag").textContent, /400ms/);
  emit({ kind: "stopped" });
  assert.equal(field("caption").textContent, "");
  assert.equal(field("lag").textContent, "");
});
