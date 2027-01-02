const { spawn } = require("node:child_process");
const { existsSync } = require("node:fs");
const { join } = require("node:path");

// 캡처 32ms 단위. OS 파이프와 모델 대기열이 늘어나도 오래된 지시를 재생하지 않는다.
const FRAME = 512;
const RATE = 16000;
const LAG_LIMIT = 2 * RATE;
const SKIPS = new Set(["UNCLEAR", "UNCERTAIN", "ASR", "TRANSLATION", "LATE"]);

// 모델 초기화 전에 수집 기능을 끄고 부모의 서비스 키를 자식에게 전달하지 않는다.
function options() {
  const keys =
    /^(?:home|lang|lc_all|path|systemroot|windir|userprofile|localappdata|appdata|temp|tmp|tmpdir)$/i;
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => keys.test(key)),
  );
  return {
    windowsHide: true,
    stdio: ["pipe", "pipe", "ignore"],
    env: { ...env, ORT_DISABLE_TELEMETRY: "1" },
  };
}

function paths(packaged, resources, lab = false) {
  const win = process.platform === "win32";
  if (packaged) {
    const root = join(resources, "solo");
    const embedded = win && existsSync(join(root, "engine", "python.exe"));
    return {
      file: join(
        root,
        "engine",
        embedded ? "python.exe" : win ? "receiver.exe" : "receiver",
      ),
      args: [
        ...(embedded ? ["-EsB", join(root, "engine", "entry.py")] : []),
        ...(lab ? ["--preview"] : []),
        join(root, "models"),
      ],
    };
  }
  return {
    file: join(
      __dirname,
      ".venv",
      ...(win ? ["Scripts", "python.exe"] : ["bin", "python"]),
    ),
    args: [
      "-EsB",
      join(__dirname, lab ? "preview.py" : "receiver.py"),
      join(__dirname, "models"),
    ],
  };
}

function startEngine(
  { file, args },
  source,
  target,
  onEvent,
  onFailure,
  launch = spawn,
) {
  const child = launch(file, [...args, source, target], options());
  let closed = false;
  let ready = false;
  let sent = 0;
  let received = 0;
  let lastEnd = 0;
  let pending = "";
  let timer;

  function stop() {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
    pending = "";
    child.stdin.destroy();
    child.stdout.destroy();
    child.kill("SIGKILL");
  }
  function fail(code = ready ? "ENGINE" : "MODEL") {
    if (closed) return;
    stop();
    onFailure(code);
  }
  function arm(ms) {
    clearTimeout(timer);
    timer = setTimeout(() => fail(ready ? "STALLED" : "MODEL"), ms);
    timer.unref();
  }

  function accept(msg) {
    if (!ready) {
      if (msg?.kind !== "ready") return fail();
      ready = true;
      arm(10000);
      onEvent({ kind: "ready" });
      return;
    }
    if (msg?.kind === "progress") {
      if (
        !Number.isSafeInteger(msg.samples) ||
        msg.samples <= received ||
        msg.samples > sent ||
        typeof msg.active !== "boolean"
      )
        return fail();
      received = msg.samples;
      arm(3000);
      onEvent({ kind: "progress", active: msg.active });
    } else if (msg?.kind === "stalled") {
      return fail("STALLED");
    } else if (msg?.kind === "skip" && SKIPS.has(msg.code)) {
      onEvent({ kind: "skip", code: msg.code });
    } else if (msg?.kind === "caption") {
      const { text, end_sample, asr_ms, translation_ms } = msg;
      if (
        typeof text !== "string" ||
        !text.trim() ||
        text.length > 180 ||
        !Number.isSafeInteger(end_sample) ||
        end_sample <= lastEnd ||
        end_sample > sent ||
        ![asr_ms, translation_ms].every(
          (n) => Number.isInteger(n) && n >= 0 && n <= 10000,
        )
      )
        return fail();
      lastEnd = end_sample;
      if (sent - end_sample >= LAG_LIMIT)
        return onEvent({ kind: "skip", code: "LATE" });
      onEvent({ kind: "caption", text, end_sample, asr_ms, translation_ms });
    } else fail();
  }

  function write(frame) {
    if (closed) return;
    if (!ready || !(frame instanceof Int16Array) || frame.length !== FRAME)
      return fail();
    sent += FRAME;
    if (sent - received > LAG_LIMIT) return fail("STALLED");
    child.stdin.write(
      Buffer.from(frame.buffer, frame.byteOffset, frame.byteLength),
    );
  }

  arm(30000);
  for (const stream of [child, child.stdin, child.stdout])
    stream.on("error", () => fail());
  child.once("exit", () => fail());
  child.stdout.setEncoding("utf8");
  child.stdout.on("data", (chunk) => {
    if (closed) return;
    pending += chunk;
    const lines = pending.split("\n");
    pending = lines.pop();
    if (pending.length > 4096) return fail();
    for (const line of lines) {
      if (closed) return;
      if (line.length > 4096) return fail();
      try {
        accept(JSON.parse(line));
      } catch {
        fail();
      }
    }
  });
  return { write, stop };
}
module.exports = { paths, startEngine, options };
