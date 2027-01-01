import { Capture, Reader, localVoice } from "./audio.mjs";

const host = window.receiver;
const $ = (id) => document.getElementById(id);
const labels = {
  idle: "대기 중",
  select: "채널 선택 중",
  armed: "채널 선택됨",
  loading: "모델 준비 중",
  connecting: "연결 중",
  live: "통역 중",
};
const errors = {
  CAPTURE: "전용 창의 소리를 받을 수 없어 중지했습니다. 창을 다시 열어 주세요.",
  DEVICE: "오디오 장치가 바뀌어 중지했습니다. 헤드셋 연결을 확인해 주세요.",
  AUDIO:
    "번역음을 재생할 수 없어 중지했습니다. 기본 음성과 출력 장치를 확인해 주세요.",
  VOICE: "들을 언어의 기본 음성을 기기에 설치한 후 다시 열어 주세요.",
  ISOLATION: "채널 또는 원음 차단 상태를 확인할 수 없어 중지했습니다.",
  SOURCE: "전용 창이나 채널이 바뀌어 수신을 종료했습니다.",
  CRASH: "전용 창이 예기치 않게 종료되어 수신을 중지했습니다.",
  HANG: "전용 창에서 응답이 없어 수신을 중지했습니다.",
  LOCK: "화면 잠금이나 절전 모드로 수신을 종료했습니다. 다시 시작해 주세요.",
  STALLED: "소리 처리가 지연되어 중지했습니다. 대기 중인 통역도 지웠습니다.",
  ENGINE: "통역 엔진이 응답하지 않아 중지했습니다. 다시 시작해 주세요.",
  MODEL: "통역 모델을 열 수 없습니다. 개인 통역용 설치 파일을 확인해 주세요.",
  GROUP: "그룹 통화를 마친 뒤 개인 통역을 시작할 수 있습니다.",
  SETUP: "전용 창을 준비하지 못했습니다. 창을 닫고 다시 시도해 주세요.",
  ASR: "이번 목소리를 인식하지 못했습니다. 다음 발화를 기다립니다.",
  UNCLEAR: "말소리가 불분명해 이번 발화를 건너뛰었습니다.",
  UNCERTAIN: "번역의 뜻을 확인하기 어려워 이번 발화를 건너뛰었습니다.",
  TRANSLATION: "이번 발화를 번역하지 못했습니다. 다음 발화를 기다립니다.",
  LATE: "번역이 늦어 이번 발화를 건너뛰었습니다. 다음 발화를 기다립니다.",
};
let state = { epoch: -1, phase: "idle" };
let active;
let noticeTimer;
let captionTimer;
let waiting = false;
const canvas = document.querySelector("canvas");
const ctx = canvas.getContext("2d");
const bars = new Float32Array(46);
const reduced = matchMedia("(prefers-reduced-motion: reduce)");

function notice(code, temporary = false) {
  clearTimeout(noticeTimer);
  $("notice").hidden = !code;
  $("notice").textContent = errors[code] || "";
  if (code) $("notice").scrollIntoView({ block: "nearest" });
  if (temporary) noticeTimer = setTimeout(() => notice(""), 5200);
}

function meter(level = 0) {
  bars.copyWithin(0, 1);
  bars[bars.length - 1] = level;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  for (const [i, amplitude] of bars.entries()) {
    const height = reduced.matches
      ? 6
      : Math.max(6, Math.min(106, amplitude * 145));
    ctx.fillStyle = amplitude > 0.005 ? "#6600ff" : "#c5c6c9";
    ctx.beginPath();
    ctx.roundRect(12 * i + 3, 55 - height / 2, 6, height, 3);
    ctx.fill();
  }
}

function voice() {
  return localVoice(speechSynthesis.getVoices(), $("target").value);
}
function refresh() {
  const selected = voice();
  $("voice").textContent = selected
    ? "기기 음성 · " + selected.name
    : "기기 음성 확인 중";
  $("start").disabled =
    waiting ||
    state.phase !== "armed" ||
    state.calling ||
    !$("consent").checked ||
    !selected ||
    $("source").value === $("target").value;
  $("open").disabled = state.calling || waiting;
  $("lab").hidden = state.phase !== "idle" || state.calling;
}

function release() {
  const old = active;
  active = undefined;
  old?.capture.close();
  old?.reader.close();
  clearTimeout(captionTimer);
  $("caption").textContent = "";
  bars.fill(0);
  meter();
}

function stop(code = "") {
  release();
  host.stop(state.epoch, code);
}

function render(next) {
  if (next.epoch < state.epoch) return;
  if (
    next.epoch === state.epoch &&
    next.phase === state.phase &&
    next.reason === state.reason &&
    next.calling === state.calling
  )
    return;
  const reset = next.epoch !== state.epoch;
  state = next;
  waiting = false;
  if (reset || state.phase === "idle") {
    release();
    $("consent").checked = false;
  }
  const { phase, calling } = state;
  const receiving = ["loading", "connecting", "live"].includes(phase);
  document.body.dataset.phase = phase;
  $("state").textContent = calling ? "그룹 통화 중" : labels[phase];
  $("setup").hidden = receiving;
  $("monitor").hidden = !receiving;
  $("start").hidden = receiving;
  $("stop").hidden = phase === "idle";
  $("stop").textContent = receiving ? "통역 중지" : "전용 창 닫기";
  $("consent").disabled = phase !== "armed";
  $("open").querySelector("span").textContent =
    phase === "idle" ? "Discord 전용 창 열기" : "Discord 전용 창 보기";
  $("guide").textContent =
    {
      select:
        "전용 창에서 대화할 채널을 열고 음성 통화에 참여한 다음 여기로 돌아오세요.",
      armed:
        "선택한 채널에서 통화에 참여했는지 확인하세요. 창 안의 알림과 다른 사람의 말소리도 함께 들어올 수 있습니다.",
    }[phase] ||
    "전용 창에서 로그인하고 통화에 참여하세요. 이 창의 원음은 처음부터 꺼져 있습니다.";
  if (receiving) {
    $("direction").textContent =
      $("source").selectedOptions[0].text +
      " → " +
      $("target").selectedOptions[0].text;
    $("liveCaptions").checked = $("captions").checked;
    $("activity").textContent =
      phase === "live" ? "상대방의 말을 기다리고 있어요" : labels[phase];
    $("count").textContent = "번역음 0회";
    $("delay").textContent = "";
    if (reset) $("stop").focus();
  } else if (phase === "armed" && reset) $("consent").focus();
  notice(calling ? "GROUP" : state.reason);
  refresh();
}

function capture({ mediaId, epoch }) {
  if (state.phase !== "connecting" || active) return;
  const selected = voice();
  if (!selected) return stop("VOICE");
  const session = { samples: 0, count: 0 };
  active = session;
  const fail = (code) => {
    if (session === active) stop(code);
  };
  session.reader = new Reader(
    selected,
    (_item, ms) => {
      if (active !== session) return;
      $("count").textContent = "번역음 " + ++session.count + "회";
      $("delay").textContent =
        "최근 합성 시작 약 " + (ms / 1000).toFixed(2) + "초";
      $("delay").title =
        "수신한 발화 끝 추정 시점부터 기기 음성 시작 알림까지의 시간입니다.";
    },
    fail,
    window.speechSynthesis,
    () => {
      if (active === session) notice("LATE", true);
    },
  );
  session.capture = new Capture((pcm, ended) => {
    if (session !== active) return;
    session.samples += pcm.length;
    session.last = ended;
    host.frame(epoch, pcm);
    let sum = 0;
    for (const s of pcm) sum += s * s;
    meter(Math.sqrt(sum / pcm.length) / 8192);
  }, fail);
  void session.capture.open(mediaId);
}

host.listen((msg) => {
  if (msg.kind === "state") return render(msg);
  if (msg.epoch !== state.epoch) return;
  if (msg.kind === "capture") return capture(msg);
  if (!active || state.phase !== "live") return;
  if (msg.kind === "progress") {
    $("activity").textContent = msg.active
      ? "상대방이 말하고 있어요"
      : "다음 말을 기다리고 있어요";
  } else if (msg.kind === "skip") {
    notice(msg.code, true);
  } else if (msg.kind === "caption") {
    const ended = active.last - (active.samples - msg.end_sample) / 16;
    if (performance.now() - ended >= 2000) return notice("LATE", true);
    notice("");
    clearTimeout(captionTimer);
    $("caption").textContent = $("liveCaptions").checked ? msg.text : "";
    captionTimer = setTimeout(() => {
      $("caption").textContent = "";
    }, 6500);
    active.reader.enqueue({ text: msg.text, ended });
  }
});

$("open").onclick = () => host.open();
$("lab").onclick = () => host.lab();
$("consent").onchange = refresh;
for (const [field, other] of [
  ["source", "target"],
  ["target", "source"],
]) {
  $(field).onchange = () => {
    if ($(field).value === $(other).value)
      $(other).value = $(field).value === "ko" ? "en" : "ko";
    refresh();
    notice(voice() ? "" : "VOICE");
  };
}
$("start").onclick = () => {
  if ($("start").disabled) return;
  waiting = true;
  refresh();
  host.start({
    epoch: state.epoch,
    app: "discord",
    consent: $("consent").checked,
    source: $("source").value,
    target: $("target").value,
  });
};
$("stop").onclick = () => stop();
$("liveCaptions").onchange = () => {
  $("captions").checked = $("liveCaptions").checked;
  $("caption").textContent = "";
};
speechSynthesis.onvoiceschanged = refresh;
window.addEventListener("pagehide", () => stop());
window.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && state.phase !== "idle") stop();
});
const initial = await host.state();
if (initial && state.epoch === -1) render(initial);
setTimeout(() => {
  if (!voice() && !state.calling && state.phase === "idle" && !state.reason)
    notice("VOICE");
}, 2000);
