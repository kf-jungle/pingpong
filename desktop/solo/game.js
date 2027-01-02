const el = (id) => document.getElementById(id);
const request = window.game.request;
let pinned = false;
let mode = "live",
  hasFile = false,
  checking = false,
  started = false,
  skipped = 0,
  unknown = 0,
  initial = true;
const errors = {
  DEVICE: "장치 연결과 48 kHz 스테레오 설정을 확인한 뒤 다시 찾아 주세요.",
  FILE: "48 kHz, 16비트 PCM, 스테레오 WAV 파일을 선택해 주세요.",
  MODEL: "모델을 불러오지 못했습니다. 시험판 파일을 확인해 주세요.",
  VOICE: "기기에 한국어 음성이 설치되어 있는지 확인해 주세요.",
  STALLED:
    "오디오 처리가 밀려 중지했습니다. 다른 앱의 부하를 줄이고 다시 시작해 주세요.",
  ENGINE: "엔진이 응답하지 않습니다. 다시 시작해 주세요.",
};
const gameGuide = window.game.mac
  ? "게임 출력과 보이스를 모두 BlackHole 2ch에만 보내세요. 헤드셋에 원음도 보내면 소리가 겹칩니다."
  : "PUBG 효과음과 보이스를 모두 CABLE Input으로 보내세요. 여기서는 CABLE Output을 고르고 ‘이 장치로 듣기’를 꺼 주세요.";
function update() {
  el("voiceGain").disabled = !el("spoken").checked;
  el("strengthPct").value = el("suppression").value + "%";
  el("voicePct").value = el("voiceGain").value + "%";
  const live = mode !== "file";
  const discord = mode === "discord";
  for (const id of ["live", "discord", "file"])
    el(id).setAttribute("aria-pressed", String(mode === id));
  el("route").hidden = !live;
  el("recording").hidden = live;
  el("controls").querySelector("summary").hidden = discord;
  el("modelLabel").hidden = el("strengthLabel").hidden = discord;
  el("inputLabel").textContent = discord
    ? "Discord 전용 입력"
    : "게임과 보이스가 섞인 입력";
  el("guide").textContent = !discord
    ? gameGuide
    : window.game.mac
      ? "Discord 출력만 BlackHole 2ch로 보내세요. 게임과 시스템 소리는 헤드셋으로 보내세요."
      : "Discord 출력은 CABLE-B Input, 여기서는 CABLE-B Output처럼 짝을 맞추세요. ‘이 장치로 듣기’는 끄세요. CABLE-A는 송신 전용입니다.";
  el("statement").textContent = discord
    ? "참여자 모두 동의했고 이 입력에는 Discord 소리만 들어옵니다."
    : live
      ? "참여자 모두 동의했고 이 입력에는 게임 소리만 들어옵니다."
      : "이 녹음을 통역해 들을 권한이 있습니다.";
  el("volumeLabel").textContent = discord ? "Discord 원음" : "게임 음량";
  el("warning").textContent = discord
    ? "알림도 입력될 수 있습니다. 참여자가 바뀌면 중지하고 다시 동의를 받으세요. 종료 후 Discord 출력을 헤드셋으로 되돌리세요."
    : "원래 목소리가 일부 남거나 통역이 틀릴 수 있습니다. 음성과 자막은 기기에서 처리하고 저장하지 않습니다.";
  el("pct").value = el("volume").value + "%";
  el("hint").textContent = discord
    ? "원음과 한국어 합성음의 크기를 따로 조절할 수 있습니다."
    : el("preset").value === "dpdf"
      ? "효과음은 별도로 처리하고 통역은 자막으로 표시합니다."
      : "효과음은 그대로 처리하고, 통역용 음성은 80ms씩 분리합니다.";
  el("refresh").disabled = checking;
  el("pick").disabled = checking;
  el("start").textContent = live ? "실시간 통역 시작" : "통역해서 듣기";
  el("start").disabled =
    started ||
    checking ||
    !el("consent").checked ||
    !el("output").value ||
    !(live ? el("input").value : hasFile);
}
function switchMode(next) {
  if ((next === "discord") !== (mode === "discord")) {
    const discord = next === "discord";
    el("volume").value = discord ? "0" : "55";
    el("spoken").checked = el("controls").open = discord;
    el("voiceGain").value = "55";
    if (el("input").options.length > 1) el("input").value = "";
  }
  mode = next;
  el("consent").checked = false;
  el("notice").hidden = true;
  update();
}
function scan() {
  checking = true;
  el("state").textContent = "장치 확인 중";
  el("consent").checked = false;
  el("notice").hidden = true;
  el("input").replaceChildren();
  el("output").replaceChildren();
  update();
  request({ kind: "devices" });
}
function list(id, items, empty) {
  const field = el(id);
  field.replaceChildren(
    ...items.map((item) => new Option(item.name, item.index)),
  );
  if (!items.length) field.add(new Option(empty, ""));
  if (items.length > 1) {
    field.add(new Option("장치 선택", ""), 0);
    field.value = "";
  }
  field.disabled = !items.length;
}
function finish(message, code) {
  started = false;
  pinned = false;
  document.body.classList.remove("pinned");
  el("compact").textContent = "작은 창으로 고정";
  el("compact").hidden = true;
  checking = false;
  document.body.dataset.phase = "";
  el("setup").hidden = el("start").hidden = false;
  el("stop").hidden = el("playing").hidden = true;
  el("consent").checked = false;
  el("state").textContent = message;
  el("notice").hidden = !code;
  el("notice").textContent = code ? errors[code] || errors.ENGINE : "";
  el("caption").textContent = el("lag").textContent = "";
  update();
  if (code) el("notice").scrollIntoView({ block: "nearest" });
}
window.game.subscribe((m) => {
  if (m.kind === "devices") {
    checking = false;
    list(
      "input",
      m.inputs,
      window.game.mac
        ? "BlackHole 2ch를 찾지 못했습니다"
        : "CABLE Output을 찾지 못했습니다",
    );
    list("output", m.outputs, "출력 장치를 연결해 주세요");
    el("state").textContent = "준비";
    if (initial && !m.inputs.length) mode = "file";
    initial = false;
    update();
  } else if (m.kind === "file") {
    hasFile = true;
    el("filename").textContent = m.name;
    el("consent").checked = false;
    update();
  } else if (m.kind === "error") finish("중지됨", m.code);
  else if (m.kind === "stopped") finish("중지됨");
  else if (m.kind === "finished") {
    el("stop").textContent = "다시 듣기 설정";
    el("state").textContent = "재생 완료";
    document.body.dataset.phase = "";
    if (!el("lag").textContent && !skipped && !unknown)
      el("caption").textContent = "통역할 말을 찾지 못했습니다.";
  } else if (started && m.kind === "running") {
    document.body.dataset.phase = "live";
    el("compact").hidden = mode === "file";
    el("state").textContent = mode !== "file" ? "통역 중" : "재생 중";
    el("caption").textContent = "상대방의 말을 기다리고 있습니다.";
  } else if (started && m.kind === "level") {
    el("level").value = m.peak;
    el("stats").textContent =
      (mode === "discord" ? "" : "효과음 처리 지연 " + m.ms + "ms · ") +
      "장치 추정 " +
      m.device +
      "ms · 끊김 " +
      m.gaps +
      "회";
  } else if (started && m.kind === "caption") {
    el("caption").textContent = m.text;
    el("lag").textContent = "감지한 말끝부터 통역 준비까지 " + m.lag + "ms";
  } else if (started && m.kind === "skip") {
    if (m.keepCaption !== true)
      el("caption").textContent = el("lag").textContent = "";
    if (m.code === "LANGUAGE") unknown++;
    else skipped++;
    el("skips").textContent = [
      skipped && "불확실하거나 늦은 발화 " + skipped + "건",
      unknown && "지원하지 않는 언어 " + unknown + "건",
    ]
      .filter(Boolean)
      .join(", ")
      .concat("을 건너뛰었습니다.");
  }
});
el("discord").onclick = () => switchMode("discord");
el("live").onclick = () => switchMode("live");
el("file").onclick = () => switchMode("file");
el("pick").onclick = () => request({ kind: "pick" });
el("refresh").onclick = scan;
el("setup").oninput = update;
for (const id of ["input", "output"]) el(id).onchange = () => switchMode(mode);
el("compact").onclick = () => {
  pinned = !pinned;
  document.body.classList.toggle("pinned", pinned);
  el("compact").textContent = pinned ? "원래 창으로" : "작은 창으로 고정";
  request({ kind: "compact", on: pinned });
};
el("stop").onclick = () => request({ kind: "stop" });
el("start").onclick = () => {
  if (el("start").disabled) return;
  started = true;
  skipped = unknown = 0;
  el("notice").hidden = el("setup").hidden = el("start").hidden = true;
  el("stop").hidden = el("playing").hidden = false;
  el("stop").textContent = "중지";
  el("stop").focus();
  el("state").textContent = "준비 중";
  el("summary").textContent =
    el("source").selectedOptions[0].text +
    " · " +
    (mode === "discord"
      ? "설치형 Discord"
      : el("preset").selectedOptions[0].text);
  el("caption").textContent = "통역을 준비하고 있습니다.";
  el("lag").textContent =
    el("stats").textContent =
    el("skips").textContent =
      "";
  el("level").value = 0;
  request({
    kind: "start",
    mode,
    source: el("source").value,
    preset: mode === "discord" ? "discord" : el("preset").value,
    consent: el("consent").checked,
    input: Number(el("input").value),
    output: Number(el("output").value),
    spoken: el("spoken").checked,
    suppression: Number(el("suppression").value) / 100,
    voice_gain: Number(el("voiceGain").value) / 100,
    volume: Number(el("volume").value) / 100,
  });
};
scan();
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && started) request({ kind: "stop" });
});
