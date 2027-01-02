const { app, BrowserWindow, ipcMain } = require("electron");
const assert = require("node:assert/strict");
const { join } = require("node:path");

async function check() {
  const folder = join(__dirname, "../solo");
  const win = new BrowserWindow({
    show: false,
    webPreferences: { preload: join(folder, "game-preload.cjs") },
  });
  const web = win.webContents;
  const run = (js) => web.executeJavaScript(js);
  async function waitFor(condition) {
    await run(`new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error("화면 갱신 시간 초과")), 2000);
      function check() {
        if (!(${condition})) return setTimeout(check, 10);
        clearTimeout(timeout);
        resolve(true);
      }
      check();
    })`);
  }
  const requests = [];
  ipcMain.on("game:request", (_, request) => requests.push(request));
  await win.loadFile(join(folder, "game.html"));
  assert.equal(requests.shift().kind, "devices");
  web.send("game:update", {
    kind: "devices",
    inputs: [{ index: 0, name: "CABLE-B Output (VB-Audio Cable B)" }],
    outputs: [{ index: 1, name: "Headset" }],
  });
  await run('el("consent").click(); el("discord").click()');
  for (const [width, height] of [
    [580, 797],
    [450, 580],
  ]) {
    win.setContentSize(width, height);
    assert.ok(
      await run(`
      el("start").disabled && !el("consent").checked &&
      el("modelLabel").hidden && el("strengthLabel").hidden &&
      el("controls").open && el("volume").value === "0" &&
      document.querySelector("main").scrollWidth <= innerWidth &&
      [...document.querySelectorAll(".modes button")].every(b=>b.scrollWidth <= b.clientWidth)
    `),
    );
  }
  await run('el("consent").click(); el("start").click()');
  const cfg = requests.shift();
  assert.equal(cfg.source, "auto");
  assert.equal(cfg.mode, "discord");
  assert.equal(cfg.preset, "discord");
  assert.equal(cfg.volume, 0);
  assert.ok(cfg.spoken && cfg.voice_gain > 0);
  web.send("game:update", { kind: "running" });
  for (const code of ["TRANSLATION", "LANGUAGE", "UNCERTAIN", "LATE"]) {
    web.send("game:update", { kind: "caption", text: "뒤에 적", lag: 100 });
    await waitFor('el("caption").textContent === "뒤에 적"');
    web.send("game:update", { kind: "skip", code });
    await waitFor('el("skips").textContent.includes("건")');
    await waitFor('!el("caption").textContent && !el("lag").textContent');
  }
  web.send("game:update", { kind: "caption", text: "왼쪽", lag: 200 });
  await waitFor('el("caption").textContent === "왼쪽"');
  await run('el("stop").click()');
  assert.equal(requests.shift().kind, "stop");
  web.send("game:update", { kind: "stopped" });
  assert.ok(await run('el("start").disabled && !el("consent").checked'));
  await run('el("live").click()');
  assert.ok(
    await run(
      '!el("modelLabel").hidden && !el("spoken").checked && el("volume").value === "55"',
    ),
  );
  win.destroy();
}

app
  .whenReady()
  .then(check)
  .then(() => app.exit(0))
  .catch((error) => {
    console.error(error);
    app.exit(1);
  });
