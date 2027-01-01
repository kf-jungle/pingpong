import { localVoice, Reader } from "./audio.mjs";

const $ = (id) => document.getElementById(id);
const tracks = [...document.querySelectorAll("[data-track]")];
const rate = 48000;
const canvas = document.querySelector("canvas");
const drawing = canvas.getContext("2d");
const audio = new AudioContext({ sampleRate: rate });
let file, split, node, reader, peaks;
let phase = "empty";
let track = "background";
let current = 0;
let started;
let tickId,
  generation = 0;
let nextLine = 0;
let cancelProbe;

function notice(text = "") {
  $("notice").hidden = !text;
  $("notice").textContent = text;
  if (text) $("notice").scrollIntoView({ block: "nearest" });
}
function voice() {
  return localVoice(speechSynthesis.getVoices(), $("target").value);
}
function setState(next) {
  phase = next;
  const busy = ["decoding", "working"].includes(next);
  for (const key of ["browse", "source", "target", "preset"])
    $(key).disabled = busy;
  $("start").disabled = busy || !file;
  $("back").textContent = busy ? "취소" : "닫기";
  $("comparison").hidden = !split;
  $("start").textContent =
    {
      decoding: "파일 확인 중",
      working: "목소리 분리 및 번역 중",
      ready: "재생",
      playing: "일시 정지",
    }[phase] || "분리하기";
  if (!split) {
    const streaming = ["dpdf", "bandit40", "bandit80"].includes(
      $("preset").value,
    );
    $("info").textContent =
      streaming && next === "working"
        ? "실제 재생 속도로 나누어 처리합니다. 파일 길이만큼 시간이 걸리며 언제든 취소할 수 있습니다."
        : busy
          ? "이 창을 닫으면 진행 중인 분석이 취소됩니다."
          : streaming
            ? "녹음을 실시간 속도로 공급해 블록 첫 표본부터 분리 완료까지 잽니다. 장치와 통역 시간은 제외합니다."
            : "앞뒤 소리를 함께 분석해 미리 분리합니다. 40ms와 80ms, DPDFNet2를 선택하면 실시간 처리 지연도 측정합니다.";
  }
}

function silence() {
  reader?.close();
  reader = undefined;
  $("translation").textContent = "";
}
function pause() {
  cancelAnimationFrame(tickId);
  if (node) {
    node.onended = null;
    if (started !== undefined) node.stop();
    started = undefined;
    node.disconnect();
    node = undefined;
  }
  silence();
  if (split) setState("ready");
}
function reset() {
  generation++;
  cancelProbe?.();
  pause();
  window.lab.cancel();
  split = null;
  current = 0;
  notice();
  setState(file ? "input" : "empty");
}

// 작은 압축 파일도 수 시간짜리 PCM으로 풀릴 수 있다. 재생 없이 길이를 먼저 검사한다.
function durationOf(chosen) {
  return new Promise((resolve, reject) => {
    const media = new Audio();
    const uri = URL.createObjectURL(chosen);
    function finish(seconds) {
      clearTimeout(timer);
      cancelProbe = undefined;
      media.onloadedmetadata = media.onerror = null;
      media.removeAttribute("src");
      media.load();
      URL.revokeObjectURL(uri);
      if (seconds === undefined) reject(new Error("METADATA"));
      else resolve(seconds);
    }
    const timer = setTimeout(() => finish(), 8000);
    cancelProbe = () => finish();
    media.preload = "metadata";
    media.muted = true;
    media.onloadedmetadata = () => finish(media.duration);
    media.onerror = () => finish();
    media.src = uri;
  });
}

async function load(chosen) {
  if (!chosen) return;
  file = undefined;
  reset();
  const id = generation;
  $("name").textContent = "녹화 파일 선택";
  $("hint").textContent = "30초 이내, 최대 64MB";
  if (chosen.size > 64 * 1024 * 1024)
    return notice("64MB 이내 파일을 선택해 주세요.");
  setState("decoding");
  try {
    const duration = await durationOf(chosen);
    if (generation !== id) return;
    if (!Number.isFinite(duration) || duration < 0.25 || duration > 30.05) {
      setState("empty");
      return notice("0.25~30초 길이를 확인할 수 있는 파일을 선택해 주세요.");
    }
    const decoded = await audio.decodeAudioData(await chosen.arrayBuffer());
    if (generation !== id) return;
    if (
      decoded.length > 30 * rate ||
      decoded.length < rate / 4 ||
      ![1, 2].includes(decoded.numberOfChannels) ||
      decoded.sampleRate !== rate
    ) {
      setState("empty");
      return notice(
        "0.25~30초 길이의 모노 또는 스테레오 파일을 선택해 주세요.",
      );
    }
    file = decoded;
    $("name").textContent = chosen.name;
    $("hint").textContent =
      decoded.duration.toFixed(1) +
      "초 · " +
      (decoded.numberOfChannels === 2 ? "스테레오" : "모노") +
      " · 파일 바꾸기";
    setState("input");
  } catch {
    if (generation !== id) return;
    setState("empty");
    notice("소리를 읽을 수 없습니다. WAV 또는 MP3 파일로 다시 시도해 주세요.");
  }
}

async function analyze() {
  const id = ++generation;
  setState("working");
  notice();
  const left = file.getChannelData(0);
  const right = file.getChannelData(file.numberOfChannels - 1);
  const pcm = new Float32Array(file.length);
  for (let i = 0; i < pcm.length; i++) pcm[i] = (left[i] + right[i]) / 2;
  try {
    const reply = await window.lab.preview({
      pcm,
      preset: $("preset").value,
      source: $("source").value,
      target: $("target").value,
    });
    if (id !== generation) return;
    const { dialogue, info } = reply;
    if (dialogue.length !== file.length) throw new Error("SIZE");
    // 모든 트랙에 같은 감쇠량을 적용해야 전환할 때 음량 차이를 비교할 수 있다.
    let maximum = 1;
    for (let i = 0; i < dialogue.length; i++) {
      const d = dialogue[i];
      maximum = Math.max(
        maximum,
        Math.abs(d),
        Math.abs(left[i]),
        Math.abs(right[i]),
        Math.abs(left[i] - d),
        Math.abs(right[i] - d),
      );
    }
    if (!Number.isFinite(maximum)) throw new Error("PCM");
    split = { dialogue, info, gain: 0.98 / maximum };
    $("position").max = file.duration;
    $("info").textContent =
      (info.p95_ms
        ? "분리 지연 P50 " +
          info.p50_ms +
          "ms · P95 " +
          info.p95_ms +
          "ms · 최대 " +
          info.max_ms +
          "ms (" +
          info.blocks +
          "블록, 장치·통역 제외). "
        : "파일을 미리 분리했습니다. ") +
      "번역 " +
      info.lines.length +
      "회 · 건너뜀 " +
      info.skipped +
      "회";
    tracks.at(-1).disabled = !info.lines.length || !voice();
    if (!info.lines.length)
      notice(
        "번역할 발화를 찾지 못했습니다. 원래 언어와 목소리 트랙을 확인해 주세요.",
      );
    else if (!voice())
      notice(
        "이 언어의 기본 음성이 기기에 없습니다. 분리한 소리만 비교할 수 있습니다.",
      );
    setState("ready");
    choose("background");
    $("comparison").scrollIntoView({ block: "nearest" });
  } catch {
    if (id !== generation) return;
    split = null;
    setState("input");
    notice("분리하지 못했습니다. 모델 설치와 파일을 확인해 주세요.");
  }
}

function bufferFor(key) {
  const buffer = audio.createBuffer(file.numberOfChannels, file.length, rate);
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const input = file.getChannelData(c);
    const data = buffer.getChannelData(c);
    for (let i = 0; i < data.length; i++) {
      const d = split.dialogue[i];
      const sample =
        key === "voice" ? d : key === "original" ? input[i] : input[i] - d;
      data[i] = sample * split.gain;
    }
  }
  return buffer;
}

function choose(key) {
  const resume = phase === "playing";
  pause();
  track = key;
  for (const button of tracks)
    button.setAttribute("aria-pressed", String(button.dataset.track === key));
  split.buffer = bufferFor(key);
  peaks = new Float32Array(115);
  for (let c = 0; c < split.buffer.numberOfChannels; c++) {
    const data = split.buffer.getChannelData(c);
    for (let i = 0; i < data.length; i++) {
      const j = Math.floor((i * peaks.length) / data.length);
      peaks[j] = Math.max(peaks[j], Math.abs(data[i]));
    }
  }
  draw();
  if (resume) void play();
}

function draw() {
  $("position").value = current;
  $("clock").textContent =
    current.toFixed(1) + " / " + file.duration.toFixed(1) + "초";
  drawing.clearRect(0, 0, canvas.width, canvas.height);
  for (const [i, peak] of peaks.entries()) {
    drawing.fillStyle =
      i / peaks.length < current / file.duration ? "#6600ff" : "#a6a5b7";
    const height = Math.max(4, Math.sqrt(peak) * 94);
    drawing.fillRect(i * 8 + 1, (96 - height) / 2, 6, height);
  }
}

function readLines() {
  if (reader) {
    const lines = split.info.lines;
    while (
      nextLine < lines.length &&
      lines[nextLine].end_ms <= current * 1000
    ) {
      const line = lines[nextLine++];
      reader.enqueue({ text: line.text, ended: performance.now() });
      if (!reader) return;
    }
  }
}

function tick() {
  if (!node) return;
  current = Math.min(audio.currentTime - started, file.duration);
  draw();
  readLines();
  if (node) tickId = requestAnimationFrame(tick);
}

async function play() {
  if (node || phase !== "ready") return;
  if (current >= file.duration - 0.005) current = 0;
  if (track === "translated") {
    const selected = voice();
    if (!selected) return notice("기기 음성을 찾지 못했습니다.");
    reader = new Reader(
      selected,
      ({ text }) => {
        $("translation").textContent = text;
      },
      () => {
        pause();
        notice("번역음을 재생할 수 없어 멈췄습니다.");
      },
    );
    nextLine = split.info.lines.findIndex(
      (line) => line.end_ms >= current * 1000,
    );
    if (nextLine < 0) nextLine = split.info.lines.length;
  }
  const playing = audio.createBufferSource();
  node = playing;
  playing.buffer = split.buffer;
  playing.connect(audio.destination);
  setState("playing");
  try {
    await audio.resume();
    if (node !== playing) return;
    playing.onended = () => {
      if (node !== playing) return;
      cancelAnimationFrame(tickId);
      node = undefined;
      playing.disconnect();
      started = undefined;
      current = file.duration;
      draw();
      setState("ready");
      readLines();
      // 끝에 걸친 번역음이 끝날 수 있게 두고 다음 조작 때 즉시 취소한다.
    };
    const startTime = audio.currentTime;
    playing.start(startTime, current);
    started = startTime - current;
    tick();
  } catch {
    if (node !== playing) return;
    pause();
    notice("오디오 장치를 확인해 주세요.");
  }
}

for (const button of tracks)
  button.onclick = () => choose(button.dataset.track);
$("browse").onclick = () => $("file").click();
$("file").onchange = () => {
  const chosen = $("file").files[0];
  $("file").value = "";
  void load(chosen);
};
for (const id of ["source", "target", "preset"])
  $(id).onchange = () => {
    if ($("target").value === $("source").value) {
      $(id === "target" ? "source" : "target").value =
        $(id).value === "ko" ? "en" : "ko";
    }
    reset();
  };
$("position").oninput = () => {
  const resume = phase === "playing";
  pause();
  current = Number($("position").value);
  draw();
  if (resume) void play();
};
$("start").onclick = () => {
  if (node) return pause();
  if (split) {
    silence();
    return void play();
  }
  if (file) void analyze();
};
$("back").onclick = () => {
  if (["working", "decoding"].includes(phase)) reset();
  else window.close();
};
window.addEventListener("pagehide", () => {
  reset();
  void audio.close();
});
window.addEventListener("keydown", (e) => {
  if (e.key === "Escape") $("back").click();
});
speechSynthesis.getVoices();
setState("empty");
