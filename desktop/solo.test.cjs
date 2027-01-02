const { test } = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { PassThrough } = require("node:stream");
const { readFileSync } = require("node:fs");
const vm = require("node:vm");
const {
  allowed,
  channel,
  discord,
  tabRequest,
  isolated,
  validPreview,
} = require("./solo/policy.cjs");
const { startEngine } = require("./solo/engine.cjs");

test("부모의 비밀값을 전달하지 않고 진단 수집을 끈 상태에서 시작한다", () => {
  const { options } = require("./solo/engine.cjs");
  const old = process.env.PP_RECEIVER_TEST_KEY;
  try {
    process.env.PP_RECEIVER_TEST_KEY = "test";
    const { env, stdio } = options();
    assert.equal(env.ORT_DISABLE_TELEMETRY, "1");
    assert.equal(env.PP_RECEIVER_TEST_KEY, undefined);
    assert.deepEqual(stdio, ["pipe", "pipe", "ignore"]);
  } finally {
    if (old === undefined) delete process.env.PP_RECEIVER_TEST_KEY;
    else process.env.PP_RECEIVER_TEST_KEY = old;
  }
});

const selected = "https://discord.com/channels/@me/123456789012345678";

test("분리 결과의 자막 길이와 시간 순서, 실시간 블록 지연을 검사한다", () => {
  const a = { end_ms: 100, text: "이동하세요" };
  const ok = { lines: [a], skipped: 0 };
  const timing = { blocks: 13, p50_ms: 125, p95_ms: 140, max_ms: 180 };
  assert.ok(validPreview(ok, 48000, "precise"));
  assert.ok(validPreview({ ...ok, ...timing }, 48000, "bandit80"));
  for (const patch of [
    { lines: [a, a] },
    { lines: [{ ...a, end_ms: 1200 }] },
    { lines: [null] },
    { skipped: -1 },
    { lines: [{ ...a, text: "x".repeat(181) }] },
    { lines: [{ ...a, text: " " }] },
  ])
    assert.ok(!validPreview({ ...ok, ...patch }, 48000, "bandit"));
  for (const patch of [
    { p50_ms: 10 },
    { max_ms: 110 },
    { blocks: 14 },
    { p95_ms: NaN },
  ]) {
    assert.ok(!validPreview({ ...ok, ...timing, ...patch }, 48000, "bandit80"));
  }
});
const request = {
  securityOrigin: "file:///",
  mediaTypes: ["audio"],
  requestingUrl: selected,
  isMainFrame: true,
};

test("동의와 지정한 앱, 서로 다른 지원 언어가 모두 필요하다", () => {
  const valid = { source: "zh", target: "ko", app: "discord", consent: true };
  assert.ok(allowed(valid));
  for (const patch of [
    { consent: "true" },
    { consent: false },
    { source: "ko" },
    { target: "auto" },
    { app: "system" },
    { app: "game" },
    { source: "../directory" },
  ])
    assert.ok(!allowed({ ...valid, ...patch }));
  assert.ok(!allowed(null));
  const a = isolated();
  assert.ok(
    !a.partition.startsWith("persist:") &&
      a.sandbox &&
      a.contextIsolation &&
      !a.nodeIntegration,
  );
  assert.notEqual(a.partition, isolated().partition);
});

test("실제 채널 주소만 선택하고 다른 출처와 로그인 페이지를 거른다", () => {
  assert.ok(channel(selected));
  assert.ok(channel(selected.replace("@me", "123456789012345678")));
  for (const url of [
    selected.replace("https:", "http:"),
    selected.replace(".com", ".com.example"),
    "blob:" + selected,
    "file:///channels/@me/123456789012345678",
    selected.replace("discord.com", "account@discord.com"),
    "about:blank",
  ])
    assert.ok(!discord(url));
  for (const url of [
    "https://discord.com/login",
    "https://discord.com/channels/@me",
    selected + "/extra",
  ])
    assert.ok(!channel(url));
});

test("로컬 패널이 선택한 최상위 창의 오디오만 허용한다", () => {
  assert.ok(tabRequest("display-capture", request, selected));
  for (const permission of [
    "media",
    "camera",
    "microphone",
    "speaker-selection",
    "clipboard-read",
  ])
    assert.ok(!tabRequest(permission, request, selected));
  for (const patch of [
    { isMainFrame: false },
    { mediaTypes: ["audio", "video"] },
    { mediaTypes: [] },
    { securityOrigin: "https://discord.com" },
    { requestingUrl: selected + "1" },
  ])
    assert.ok(
      !tabRequest("display-capture", { ...request, ...patch }, selected),
    );
});

function mockEngine() {
  const events = [],
    errors = [];
  const child = Object.assign(new EventEmitter(), {
    stdin: new PassThrough(),
    stdout: new PassThrough(),
    kills: 0,
    kill() {
      this.kills++;
    },
  });
  child.stdin.resume();
  const io = startEngine(
    { file: "test", args: ["local"] },
    "en",
    "ko",
    (e) => events.push(e),
    (err) => errors.push(err),
    () => child,
  );
  const line = (data) => child.stdout.write(JSON.stringify(data) + "\n");
  return { io, child, events, errors, line };
}

const frame = new Int16Array(512);
const caption = {
  kind: "caption",
  text: "시험",
  end_sample: 480,
  asr_ms: 5,
  translation_ms: 12,
};

test("늦은 자막은 건너뛰고 추론기가 멈추면 수신을 닫는다", () => {
  const { io, events, errors, line } = mockEngine();
  line({ kind: "ready" });
  for (let i = 1; i <= 70; i++) {
    io.write(frame);
    if (i % 8 === 0)
      line({ kind: "progress", samples: i * 512, active: false });
  }
  line(caption);
  assert.deepEqual(events.at(-1), { kind: "skip", code: "LATE" });
  line({ ...caption, end_sample: 68 * 512 });
  assert.equal(events.at(-1).kind, "caption");
  assert.equal(errors.length, 0);
  line({ kind: "stalled" });
  assert.deepEqual(errors, ["STALLED"]);
});

test("분할된 파이프 응답을 한 번 처리하고 번역 실패 뒤 다음 발화를 받는다", () => {
  const { io, child, events, errors, line } = mockEngine();
  child.stdout.write('{"kind":');
  child.stdout.write('"ready"}\r\n');
  io.write(frame);
  line({ kind: "skip", code: "TRANSLATION" });
  line({ ...caption, raw: "제거할 시험 필드" });
  assert.deepEqual(events, [
    { kind: "ready" },
    { kind: "skip", code: "TRANSLATION" },
    caption,
  ]);
  assert.deepEqual(errors, []);
  io.stop();
  io.stop();
  child.emit("exit", 1);
  assert.equal(child.kills, 1);
  assert.ok(child.stdin.destroyed && child.stdout.destroyed);
  assert.deepEqual(errors, []);
});

test("지연, 크기 초과, 중복 응답 또는 잘못된 프레임에서 한 번만 닫는다", () => {
  for (const cause of [
    "lag",
    "bad",
    "big",
    "repeat",
    "future",
    "early",
    "crash",
  ]) {
    const { io, child, errors, line, events } = mockEngine();
    if (cause !== "early") line({ kind: "ready" });
    io.write(frame);
    if (cause === "lag") for (let i = 0; i < 64; i++) io.write(frame);
    if (cause === "bad") io.write(new Int16Array(513));
    if (cause === "big") child.stdout.write("0".repeat(4097));
    if (cause === "repeat") {
      line(caption);
      line(caption);
    }
    if (cause === "future") line({ ...caption, end_sample: 700 });
    if (cause === "crash") child.emit("exit", 1);
    const previous = events.length;
    io.write(frame);
    child.stdout.emit("data", JSON.stringify(caption) + "\n");
    assert.equal(events.length, previous);
    assert.equal(errors.length, 1, cause);
    assert.equal(child.kills, 1);
  }
});

test("마이크를 요구하지 않고 중지 뒤 늦게 열린 스트림도 닫는다", async () => {
  const { Capture } = await import("./solo/audio.mjs");
  const devices = new EventTarget();
  let resolve,
    constraints,
    stopped = 0;
  devices.getUserMedia = (options) => {
    constraints = options;
    return new Promise((done) => {
      resolve = done;
    });
  };
  const capture = new Capture(assert.fail, assert.fail, devices);
  const opening = capture.open("test");
  capture.close();
  resolve({
    getTracks: () => [
      {
        stop() {
          stopped++;
        },
      },
    ],
  });
  await opening;
  assert.equal(stopped, 1);
  assert.deepEqual(constraints, {
    video: false,
    audio: {
      mandatory: { chromeMediaSource: "tab", chromeMediaSourceId: "test" },
    },
  });
  devices.dispatchEvent(new Event("devicechange"));
});

test("기기 음성만 순서대로 재생하고 중지 후 이벤트와 큐를 폐기한다", async (t) => {
  const { Reader, localVoice } = await import("./solo/audio.mjs");
  global.SpeechSynthesisUtterance = class {
    constructor(text) {
      this.text = text;
    }
  };
  t.after(() => delete global.SpeechSynthesisUtterance);
  const voice = { voiceURI: "ko", lang: "ko-KR", localService: true };
  const voices = [{ ...voice, localService: false }, voice];
  const calls = [],
    starts = [],
    errors = [];
  let cancelled = 0;
  const synth = {
    getVoices: () => voices,
    speak: (u) => calls.push(u),
    cancel: () => cancelled++,
  };
  assert.equal(localVoice(voices, "ko"), voice);
  const system = { ...voice, voiceURI: "ko-default", default: true };
  assert.equal(localVoice([...voices, system], "ko"), system);
  assert.equal(localVoice(voices, "zh"), undefined);
  const reader = new Reader(
    voice,
    (item) => starts.push(item.text),
    (e) => errors.push(e),
    synth,
  );
  for (const text of ["하나", "둘", "셋"])
    reader.enqueue({ text, ended: performance.now() });
  assert.equal(calls.length, 1);
  calls[0].onstart();
  calls[0].onend();
  assert.equal(calls.length, 2);
  reader.close();
  calls[1].onstart();
  calls[1].onend();
  calls[1].onerror();
  assert.deepEqual(starts, ["하나"]);
  assert.equal(calls.length, 2);
  assert.equal(cancelled, 1);
  assert.deepEqual(errors, []);
});

test("라이브에서 오래된 합성 대기만 버리고 최근 발화부터 복구한다", async (t) => {
  const { Reader } = await import("./solo/audio.mjs");
  global.SpeechSynthesisUtterance = class {
    constructor(text) {
      this.text = text;
    }
  };
  t.after(() => delete global.SpeechSynthesisUtterance);
  const voice = { voiceURI: "ko", lang: "ko-KR", localService: true };
  const spoken = [],
    dropped = [];
  const reader = new Reader(
    voice,
    () => {},
    assert.fail,
    {
      getVoices: () => [voice],
      speak: (item) => spoken.push(item),
      cancel() {},
    },
    (item) => dropped.push(item.text),
  );
  t.after(() => reader.close());
  const ended = performance.now();
  reader.enqueue({ text: "재생 중", ended });
  reader.enqueue({ text: "초과", ended: ended - 2400 });
  reader.enqueue({ text: "기한 만료", ended: ended - 2100 });
  reader.enqueue({ text: "최근", ended });
  assert.deepEqual(dropped, ["초과"]);
  spoken[0].onstart();
  spoken[0].onend();
  assert.deepEqual(dropped, ["초과", "기한 만료"]);
  assert.deepEqual(
    spoken.map((x) => x.text),
    ["재생 중", "최근"],
  );
  spoken[1].onstart();
  spoken[1].onend();
  reader.enqueue({ text: "다음", ended: performance.now() });
  assert.equal(spoken[2].text, "다음");
});

test("기기 음성이 사라지거나 합성에 실패해도 다른 음성을 재생하지 않는다", async (t) => {
  const { Reader } = await import("./solo/audio.mjs");
  global.SpeechSynthesisUtterance = class {};
  t.after(() => delete global.SpeechSynthesisUtterance);
  for (const reason of ["VOICE", "AUDIO", "STALLED", "NO_START"]) {
    const voice = { voiceURI: "test", lang: "ko-KR", localService: true };
    const calls = [],
      errors = [];
    const synth = {
      getVoices: () => [{ ...voice, localService: reason !== "VOICE" }],
      speak: (u) => {
        calls.push(u);
        if (reason === "NO_START") u.onend();
        else u.onerror();
      },
      cancel() {},
    };
    const reader = new Reader(
      voice,
      assert.fail,
      (code) => errors.push(code),
      synth,
    );
    reader.enqueue({
      text: "검사",
      ended: performance.now() - (reason === "STALLED" ? 3000 : 0),
    });
    assert.deepEqual(errors, [reason === "NO_START" ? "AUDIO" : reason]);
    assert.equal(calls.length, ["AUDIO", "NO_START"].includes(reason) ? 1 : 0);
    reader.close();
  }
});

test("오디오 처리기는 512표본으로 제한하고 스피커에 쓰지 않는다", () => {
  let Processor;
  const messages = [];
  const context = {
    currentFrame: 0,
    AudioWorkletProcessor: class {
      port = { postMessage: (data) => messages.push(data) };
    },
    registerProcessor: (_name, c) => {
      Processor = c;
    },
  };
  vm.runInNewContext(
    readFileSync(require.resolve("./solo/worklet.js"), "utf8"),
    context,
  );
  const node = new Processor();
  const output = new Float32Array(128);
  for (const level of [2, -2, 0.5, 0.1]) {
    node.process([[new Float32Array(128).fill(level)]], [[output]]);
    context.currentFrame += 128;
  }
  assert.ok(output.every((x) => x === 0));
  assert.equal(messages.length, 1);
  const { frame, endFrame } = messages[0];
  assert.equal(frame.length, 512);
  assert.equal(endFrame, 512);
  assert.deepEqual([frame[0], frame[128], frame[256]], [32767, -32768, 16384]);
});
