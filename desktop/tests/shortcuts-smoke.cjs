const { app, BrowserWindow, protocol, globalShortcut } = require("electron");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const dir = fs.mkdtempSync(
  path.join(require("node:os").tmpdir(), "pp-shortcuts-"),
);
app.setPath("userData", dir);
app.on("quit", () => fs.rmSync(dir, { recursive: true, force: true }));
app.whenReady().then(async () => {
  try {
    protocol.handle(
      "https",
      () =>
        new Response("<!doctype html><title>Test</title>", {
          headers: { "content-type": "text/html" },
        }),
    );
    const win = new BrowserWindow({
      show: false,
      webPreferences: {
        preload: path.join(__dirname, "../preload.cjs"),
        sandbox: true,
        contextIsolation: true,
      },
    });
    let calling = true;
    const valid = (e) => e.senderFrame === win.webContents.mainFrame;
    const bindings = require("../shortcuts.cjs").attachShortcuts(
      win,
      valid,
      () => calling,
    );
    const callbacks = new Map();
    const register = globalShortcut.register.bind(globalShortcut);
    globalShortcut.register = (key, fn) => {
      callbacks.set(key, fn);
      return register(key, fn);
    };
    await win.loadURL("https://ping-pong.tech/");
    const run = (s) => win.webContents.executeJavaScript(s);
    const apply = (key) =>
      run(
        'window.pingpongDesktop.shortcuts({agent:"' +
          key +
          '",mic:"",listen:"",translate:"",overlay:""},false)',
      );
    await run(
      "window.events=[];void window.pingpongDesktop.onShortcut((id,key)=>window.events.push([id,key]))",
    );
    const failed = await run(
      'window.pingpongDesktop.shortcuts({agent:"F7",mic:"",listen:"F10",translate:"F9",overlay:""},false)',
    );
    for (const [id, key] of Object.entries({
      agent: "F7",
      translate: "F9",
      listen: "F10",
    })) {
      assert.equal(globalShortcut.isRegistered(key), !failed.includes(id));
    }
    console.log("기본값 중 OS가 거부한 동작", failed);
    assert.deepEqual(await apply("F20"), []);
    for (const k of ["F7", "F9", "F10"])
      assert.ok(!globalShortcut.isRegistered(k));
    assert.ok(globalShortcut.isRegistered("F20"));
    callbacks.get("F20")();
    callbacks.get("F20")();
    await new Promise((resolve) => setTimeout(resolve, 80));
    assert.deepEqual(await run("window.events"), [["agent", "F20"]]);
    assert.deepEqual(await apply("F19"), []);
    assert.ok(
      !globalShortcut.isRegistered("F20") && globalShortcut.isRegistered("F19"),
    );
    calling = false;
    bindings.clear();
    assert.ok(!globalShortcut.isRegistered("F19"));
    console.log("PASS · 실제 등록 및 해제, 모의 반복 입력과 IPC");
    app.quit();
  } catch (error) {
    console.error(error);
    app.exit(1);
  }
});
