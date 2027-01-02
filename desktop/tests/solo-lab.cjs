const { app, BrowserWindow } = require("electron");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const profile = fs.mkdtempSync(path.join(os.tmpdir(), "pp-lab-"));
const shots = process.argv.find((a) => a.startsWith("--shots="))?.slice(8);
app.setPath("userData", profile);
app.on("quit", () => fs.rmSync(profile, { recursive: true, force: true }));
app.on("browser-window-created", (_e, win) => {
  win.show = () => {};
});
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn) {
  const end = Date.now() + 60000;
  while (Date.now() < end) {
    if (await fn()) return;
    await wait(80);
  }
  throw new Error("조건 대기 시간 초과");
}

// 로컬에서 만든 2초짜리 스테레오 시험음이다.
function wav() {
  const frames = 96000;
  const bytes = Buffer.alloc(44 + frames * 4);
  bytes.write("RIFF", 0);
  bytes.writeUInt32LE(bytes.length - 8, 4);
  bytes.write("WAVEfmt ", 8);
  bytes.writeUInt32LE(16, 16);
  bytes.writeUInt16LE(1, 20);
  bytes.writeUInt16LE(2, 22);
  bytes.writeUInt32LE(48000, 24);
  bytes.writeUInt32LE(192000, 28);
  bytes.writeUInt16LE(4, 32);
  bytes.writeUInt16LE(16, 34);
  bytes.write("data", 36);
  bytes.writeUInt32LE(frames * 4, 40);
  for (let i = 0; i < frames; i++) {
    bytes.writeInt16LE(2400 * Math.sin(i / 11), 44 + i * 4);
    bytes.writeInt16LE(4800 * Math.sin(i / 13), 46 + i * 4);
  }
  return bytes;
}

async function test() {
  const { attachSolo } = require("../solo/host.cjs");
  const solo = attachSolo(
    () => false,
    () => {},
  );
  solo.show();
  const panel = BrowserWindow.getAllWindows()[0];
  const run = (js) => panel.webContents.executeJavaScript(js, true);
  await until(() => run('document.body?.dataset.phase==="idle"'));
  await run('document.querySelector("#lab").click()');
  await until(() => BrowserWindow.getAllWindows().length === 2);
  const lab = BrowserWindow.getAllWindows().find((w) => w !== panel);
  lab.webContents.audioMuted = true;
  const probe = (js) => lab.webContents.executeJavaScript(js, true);
  const snap = async (name) => {
    if (!shots) return;
    await wait(150);
    fs.writeFileSync(
      path.join(shots, name + ".png"),
      (await lab.webContents.capturePage()).toPNG(),
    );
  };
  await until(() =>
    probe('!!document.querySelector("#browse") && !!window.lab'),
  );
  assert.equal(await probe("typeof window.receiver"), "undefined");
  const inject = async (data) => {
    await probe(`{
      const f=new File([Uint8Array.from(atob("${data.toString("base64")}"),c=>c.charCodeAt(0))],"연습 경기.wav",{type:"audio/wav"});
      const dt=new DataTransfer();dt.items.add(f);
      const input=document.querySelector("#file");input.files=dt.files;input.dispatchEvent(new Event("change"));
      true;
    }`);
  };
  const click = (id) => probe('document.querySelector("#' + id + '").click()');
  await inject(Buffer.from([0, 1, 2]));
  await until(() => probe('!document.querySelector("#notice").hidden'));
  // 같은 작은 파일의 샘플레이트를 낮춰 30초를 초과하는 길이로 만든다.
  const long = wav();
  long.writeUInt32LE(2000, 24);
  long.writeUInt32LE(8000, 28);
  await inject(long);
  await until(() => probe('!document.querySelector("#notice").hidden'));
  assert.ok(await probe('document.querySelector("#start").disabled'));
  await inject(wav());
  await until(() => probe('!document.querySelector("#start").disabled'));
  await snap("lab-input");
  await click("start");
  await click("back");
  assert.equal(await probe('document.querySelector("#start").disabled'), false);
  for (const model of ["dpdf", "bandit80", "bandit40", "bandit", "precise"]) {
    await probe(
      `{const input=document.querySelector("#preset");input.value="${model}";input.dispatchEvent(new Event("change"));true;}`,
    );
    await click("start");
    await until(() => probe('!document.querySelector("#start").disabled'));
    if (await probe('document.querySelector("#comparison").hidden'))
      throw new Error(
        await probe('document.querySelector("#notice").innerText'),
      );
    assert.equal(
      await probe(
        'document.querySelector("[aria-pressed=true]").dataset.track',
      ),
      "background",
    );
    if (model === "dpdf") await snap("lab-result");
    await click("start");
    await until(() =>
      probe('Number(document.querySelector("#position").value) > .07'),
    );
    const pos = await probe(
      'Number(document.querySelector("#position").value)',
    );
    await probe('document.querySelector("[data-track=voice]").click()');
    await wait(150);
    assert.ok(
      (await probe('Number(document.querySelector("#position").value)')) > pos,
    );
    await click("start");
    console.log("PASS lab", model);
  }
  await click("back");
  await until(() => lab.isDestroyed());
  solo.close();
}
app
  .whenReady()
  .then(test)
  .then(() => app.exit(0))
  .catch((e) => {
    console.error(e);
    app.exit(1);
  });
