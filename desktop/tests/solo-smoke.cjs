// 자체 테스트 창으로 Discord 채널을 대체한다. 실제 네트워크와 마이크를 쓰지 않는다.
const { app, BrowserWindow } = require("electron");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { connect, tone } = require("./solo-source.cjs");
const profile = fs.mkdtempSync(path.join(os.tmpdir(), "pp-receiver-"));
const shots = process.argv.find((a) => a.startsWith("--shots="))?.slice(8);
const speech = process.argv.includes("--speech");
const soak = process.argv.includes("--soak");
app.setPath("userData", profile);
app.commandLine.appendSwitch("use-fake-device-for-media-stream");
app.on("quit", () => fs.rmSync(profile, { recursive: true, force: true }));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, max = 8000) {
  const deadline = Date.now() + max;
  while (Date.now() < deadline) {
    const value = await fn();
    if (value) return value;
    await wait(60);
  }
  throw new Error("조건 대기 시간 초과");
}

app.on("session-created", (ses) => {
  ses.protocol.handle("https", ({ url }) => {
    assert.equal(new URL(url).origin, "https://discord.com");
    return new Response(
      "<!doctype html><title>로컬 검사</title><h1>로컬 검사</h1>",
      {
        headers: { "content-type": "text/html;charset=utf-8" },
      },
    );
  });
});

app.on("browser-window-created", (_e, win) => {
  win.show = () => {};
});

function fixture(voice, text, trim = false) {
  const file = path.join(profile, "test.aiff");
  execFileSync("say", ["-v", voice, "-o", file, text]);
  const pcm = execFileSync("ffmpeg", [
    "-v",
    "error",
    "-i",
    file,
    "-ac",
    "1",
    "-ar",
    "16000",
    "-f",
    "s16le",
    "-",
  ]);
  fs.unlinkSync(file);
  assert.ok(pcm.length > 5000);
  if (trim) {
    let begin = 0,
      end = pcm.length;
    while (begin < end && Math.abs(pcm.readInt16LE(begin)) < 131) begin += 2;
    while (begin < end && Math.abs(pcm.readInt16LE(end - 2)) < 131) end -= 2;
    assert.ok(end > begin);
    return JSON.stringify(pcm.subarray(begin, end).toString("base64"));
  }
  return JSON.stringify(pcm.toString("base64"));
}

async function test() {
  const benchmark =
    process.argv.includes("--measure") && require("./solo-measure.cjs");
  const fixtures = benchmark && benchmark.fixtures(fixture);
  const english = speech && fixture("Samantha", "Don't shoot.");
  const chinese = speech && fixture("Tingting", "往右走");
  let calling = false;
  const { attachSolo } = require("../solo/host.cjs");
  const solo = attachSolo(
    () => calling,
    () => {},
  );
  solo.show();
  const panel = BrowserWindow.getAllWindows()[0];
  const run = (js) => panel.webContents.executeJavaScript(js, true);
  const phase = () => run("document.body.dataset.phase");
  const snap = async (name) => {
    if (shots) {
      await wait(180);
      const image = await panel.webContents.capturePage();
      fs.writeFileSync(path.join(shots, name + ".png"), image.toPNG());
    }
  };
  const prepare = async () => {
    await run('document.querySelector("#open").click()');
    const remote = await until(() =>
      BrowserWindow.getAllWindows().find(
        (w) =>
          w !== panel &&
          w.webContents.getURL().startsWith("https://discord.com"),
      ),
    );
    const web = remote.webContents;
    await until(async () => (await phase()) === "select");
    assert.ok(web.audioMuted);
    assert.equal(
      await web.executeJavaScript("typeof window.receiver"),
      "undefined",
    );
    assert.equal(
      await web.executeJavaScript(
        "navigator.mediaDevices.getUserMedia({audio:true}).then(()=>true,()=>false)",
      ),
      false,
    );
    await web.executeJavaScript(
      'history.replaceState({},"","/channels/@me/123456789098765432")',
    );
    await until(async () => (await phase()) === "armed");
    assert.ok(await run('document.querySelector("#start").disabled'));
    return remote;
  };
  const start = async (remote) => {
    await run('document.querySelector("#consent").click()');
    await until(() => run('!document.querySelector("#start").disabled'));
    await snap("armed");
    const web = remote.webContents;
    await web.executeJavaScript("(" + connect.toString() + ")()", true);
    await until(() =>
      web.executeJavaScript(
        'test.to.connectionState === "connected" && !test.target.paused',
      ),
    );
    await run('document.querySelector("#start").click()');
    await until(async () => {
      const current = await phase();
      if (current === "idle") throw new Error("수신 중단");
      return current === "live";
    }, 25000);
    assert.ok(web.audioMuted);
  };
  let background;
  try {
    await until(async () => (await phase()) === "idle");
    await until(() =>
      run(
        'document.querySelector("#voice").innerText.startsWith("기기 음성 ·")',
      ),
    );
    await snap("setup");
    panel.setSize(390, 540);
    await snap("compact");
    panel.setSize(490, 680);
    assert.ok(await run('document.querySelector("#start").disabled'));
    assert.ok(await run('document.querySelector("#consent").disabled'));
    await run(`
      window.report = {captions:0, skips:0, plays:0, starts:0, ends:0, cancelled:0, failures:0};
      window.receiver.listen(({kind,code,asr_ms,translation_ms})=>{
        if(kind==="caption") {
          report.captions++;
          window.timing={asr_ms,translation_ms,caption_ms:Date.now()};
        }
        if(kind==="skip") { report.skips++; report.lastSkip=code; }
      });
      const speakLocal = speechSynthesis.speak.bind(speechSynthesis);
      speechSynthesis.speak = (u)=>{
        if(!u.voice?.localService) throw new Error("기기 음성 누락");
        report.plays++;
        u.volume = 0;
        u.addEventListener("start",()=>{
          report.starts++;
          window.trials?.push({started:Date.now(),text:u.text,...window.timing});
        });
        u.addEventListener("end",()=>{report.ends++});
        u.addEventListener("error",(e)=>{
          if(e.error === "interrupted" || e.error === "canceled") report.cancelled++;
          else report.failures++;
        });
        speakLocal(u);
      };
      true
    `);
    if (benchmark)
      return await benchmark.measure(fixtures, {
        run,
        prepare,
        start,
        until,
        wait,
      });
    const conn = await prepare();
    const sourceSession = conn.webContents.session;
    assert.ok(!sourceSession.isPersistent());
    await sourceSession.cookies.set({
      url: "https://discord.com",
      name: "test",
      value: "test",
    });
    assert.equal((await sourceSession.cookies.get({ name: "test" })).length, 1);
    // 별도 창에서 동시에 다른 주파수를 낸다.
    background = new BrowserWindow({
      show: false,
      webPreferences: { partition: "test-game", backgroundThrottling: false },
    });
    background.webContents.audioMuted = true;
    await background.loadURL("data:text/html,<title>game</title>");
    await background.webContents.executeJavaScript(
      `
      const ac=new AudioContext(),osc=ac.createOscillator(),gain=ac.createGain();
      osc.frequency.value=1250;gain.gain.value=.09;
      osc.connect(gain).connect(ac.destination);osc.start();ac.resume();true
    `,
      true,
    );
    let frames = 0,
      hit = 0,
      other = 0;
    const measure = (_e, _epoch, pcm) => {
      frames++;
      if (tone(500, pcm) > 0.01) hit++;
      if (tone(1250, pcm) > 0.01) other++;
    };
    panel.webContents.ipc.on("solo:frame", measure);
    await start(conn);
    const begin = Date.now();
    await until(() => hit >= 30);
    await snap("live");
    let checks = 0;
    do {
      await wait(250);
      assert.ok(!conn.isDestroyed() && conn.webContents.audioMuted);
      assert.equal(await phase(), "live");
      checks++;
    } while (soak && Date.now() - begin < 600000);
    panel.webContents.ipc.off("solo:frame", measure);
    assert.equal(other, 0);
    assert.ok(hit >= frames * 0.9);
    const report = await run("report");
    console.log(
      JSON.stringify({
        elapsed_ms: Date.now() - begin,
        frames,
        hit,
        other,
        checks,
        ...report,
      }),
    );
    assert.equal(report.captions, 0);
    assert.equal(report.plays, 0);
    // 실제 엔진의 번역 오류 분기는 Python에서, 해당 이벤트 수신 이후의 무음과
    // 다음 정상 발화 복구는 이 창에서 검사한다.
    const { epoch } = await run("receiver.state()");
    panel.webContents.send("solo:event", {
      kind: "skip",
      code: "TRANSLATION",
      epoch,
    });
    await until(() => run('report.lastSkip === "TRANSLATION"'));
    assert.match(
      await run('document.querySelector("#notice").innerText'),
      /번역하지 못/,
    );
    assert.equal(await phase(), "live");
    assert.equal(await run("report.plays"), 0);
    assert.ok(conn.webContents.audioMuted);
    if (speech) {
      await conn.webContents.executeJavaScript("speak(" + english + ")");
      await until(() => run("report.starts===1"));
      assert.match(
        await run('document.querySelector("#caption").innerText'),
        /쏘지 마/,
      );
      await snap("caption");
      await until(() => run("report.ends===1"));
      assert.equal(await phase(), "live");
    }
    await run('document.querySelector("#stop").click()');
    await until(async () => (await phase()) === "idle");
    assert.ok(conn.isDestroyed());
    await until(
      async () =>
        (await sourceSession.cookies.get({ name: "test" })).length === 0,
    );
    assert.equal(
      await run('document.querySelector("#consent").checked'),
      false,
    );
    assert.equal(
      await run('document.querySelector("#caption").textContent'),
      "",
    );
    const back = await prepare();
    await run('document.querySelector("#source").value="zh"');
    await start(back);
    if (speech) {
      await back.webContents.executeJavaScript("speak(" + chinese + ")");
      await until(() => run("report.starts===2"));
      assert.match(
        await run('document.querySelector("#caption").innerText'),
        /오른/,
      );
    }
    calling = true;
    solo.groupChanged();
    await until(async () => (await phase()) === "idle");
    assert.ok(back.isDestroyed());
    await until(() =>
      run("!speechSynthesis.speaking && !speechSynthesis.pending"),
    );
    assert.equal(
      await run('document.querySelector("#caption").textContent'),
      "",
    );
    assert.ok(await run('document.querySelector("#open").disabled'));
    assert.equal(await run("report.failures"), 0);
    if (speech) assert.equal(await run("report.starts"), 2);
    await snap("group");
    calling = false;
    solo.groupChanged();
    const changed = await prepare();
    await start(changed);
    await run(
      'navigator.mediaDevices.dispatchEvent(new Event("devicechange"))',
    );
    await until(async () => (await phase()) === "idle");
    assert.ok(changed.isDestroyed());
    assert.match(
      await run('document.querySelector("#notice").innerText'),
      /장치/,
    );
    await snap("device");
    const cancelled = await prepare();
    await run(
      'document.querySelector("#consent").click();document.querySelector("#start").click();document.querySelector("#stop").click()',
    );
    await until(async () => (await phase()) === "idle");
    assert.ok(cancelled.isDestroyed());
    const moved = await prepare();
    await run('document.querySelector("#consent").click()');
    await moved.webContents.executeJavaScript(
      'history.replaceState({},"","/channels/@me/123456789098765433")',
    );
    await until(() => run('!document.querySelector("#consent").checked'));
    assert.ok(await run('document.querySelector("#start").disabled'));
    await start(moved);
    await moved.webContents
      .executeJavaScript(
        'history.replaceState({},"","/channels/@me/123456789098765434")',
      )
      .catch(() => {
        assert.ok(moved.isDestroyed());
      });
    await until(async () => (await phase()) === "idle");
    assert.ok(moved.isDestroyed());
    const isolation = await prepare();
    await start(isolation);
    // 기기나 Chromium의 음소거는 유지한다. 읽기 결과만 바꿔 차단 동작을 유발한다.
    Object.defineProperty(isolation.webContents, "audioMuted", {
      configurable: true,
      get: () => false,
    });
    await until(async () => (await phase()) === "idle");
    assert.ok(isolation.isDestroyed());
    assert.match(
      await run('document.querySelector("#notice").innerText'),
      /원음 차단/,
    );
    if (speech) {
      const broken = await prepare();
      await start(broken);
      await run(
        'window.savedSpeaker = speechSynthesis.speak; speechSynthesis.speak = () => {throw new Error("모의 합성 오류")}; true',
      );
      await broken.webContents.executeJavaScript("speak(" + chinese + ")");
      await until(async () => (await phase()) === "idle");
      assert.ok(broken.isDestroyed());
      assert.equal(await run("report.starts"), 2);
      assert.equal(
        await run('document.querySelector("#caption").textContent'),
        "",
      );
      assert.match(
        await run('document.querySelector("#notice").innerText'),
        /재생할 수 없/,
      );
      await run("speechSynthesis.speak = window.savedSpeaker; true");
      await snap("tts-error");
    }
    const last = await prepare();
    await start(last);
    last.webContents.forcefullyCrashRenderer();
    await until(async () => (await phase()) === "idle");
    assert.ok(last.isDestroyed());
    console.log("PASS solo", await run("report"));
  } catch (error) {
    if (!panel.isDestroyed()) {
      console.error(
        "상태",
        await phase(),
        await run('document.querySelector("#notice")?.innerText'),
        await run("window.report"),
      );
      await snap("error");
    }
    throw error;
  } finally {
    solo.close();
    background?.destroy();
  }
}

app
  .whenReady()
  .then(test)
  .then(() => app.exit(0))
  .catch((e) => {
    console.error(e);
    app.exit(1);
  });
