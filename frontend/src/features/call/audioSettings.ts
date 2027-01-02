import processorUrl from "./noiseProcessor?worker&url";
import { create } from "zustand";
import { z } from "zod";
import type { Room, AudioProcessorOptions } from "livekit-client";

const percent = z.number().min(0).max(100);
const schema = z.object({
  input: z.string(),
  output: z.string(),
  send: percent,
  listen: percent,
  threshold: percent,
  suppression: z.boolean().default(true),
  autoNoise: z.boolean().default(false),
});
type Settings = z.infer<typeof schema>;
const key = "pingpong.audio.v1";
export function restore(raw: string | null): Settings {
  if (raw)
    try {
      const saved = JSON.parse(raw);
      const settings = schema.parse(saved);
      // 분리 전 두 기준을 함께 쓰던 기기는 사용자가 정한 차단 기준을 보존한다.
      if (!("suppression" in saved) && settings.threshold > 0)
        settings.autoNoise = false;
      return settings;
    } catch {
      /* 손상된 저장값은 기본값으로 복구한다. */
    }
  return {
    input: "",
    output: "",
    send: 100,
    listen: 100,
    threshold: 0,
    autoNoise: true,
    suppression: true,
  };
}
function read() {
  try {
    return restore(localStorage.getItem(key));
  } catch {
    return restore(null);
  }
}
export const useAudio = create<
  Settings & {
    notice: string;
    busy: boolean;
    monitoring: boolean;
    /** 전체 듣기 끄기. 저장하면 다음 접속에서 고장으로 오해하므로 이번 방에서만 쓴다. */
    deafened: boolean;
  }
>(() => ({
  ...read(),
  notice: "",
  busy: false,
  monitoring: false,
  deafened: false,
}));
function warn(notice: string) {
  useAudio.setState({ notice });
}
function save(change: Partial<Settings>) {
  useAudio.setState(change);
  try {
    localStorage.setItem(
      key,
      JSON.stringify(schema.parse(useAudio.getState())),
    );
  } catch {
    warn("이 기기에서는 설정이 이번 접속에만 적용돼요.");
  }
}
export function setAutoNoise(autoNoise: boolean) {
  save({ autoNoise });
}
export function suppressionMatches(
  settings: MediaTrackSettings,
  enabled: boolean,
) {
  const isolation =
    "voiceIsolation" in settings && settings.voiceIsolation === true;
  return enabled
    ? isolation || settings.noiseSuppression === true
    : !isolation && settings.noiseSuppression === false;
}

export async function setDeviceSuppression(suppression: boolean) {
  if (useAudio.getState().busy) return;
  const room = current;
  if (room) useAudio.setState({ busy: true, notice: "" });
  save({ suppression });
  if (!room) return;
  try {
    const { Track } = await import("livekit-client");
    if (current !== room) return;
    const publication = () =>
      room.localParticipant.getTrackPublication(Track.Source.Microphone)
        ?.audioTrack;
    const track = publication();
    if (!track) return;
    const currentTrack = () => current === room && publication() === track;
    const applied = () =>
      suppressionMatches(track.getSourceTrackSettings(), suppression);
    // Chrome은 제약 적용 성공을 반환해도 실제 캡처 설정이 유지될 수 있다.
    await track
      .applyConstraints({
        noiseSuppression: suppression,
        voiceIsolation: suppression,
      })
      .catch(() => {});
    if (!currentTrack() || applied()) return;
    if (track.isMuted) {
      warn("음소거 중에 바꾼 잡음 제거 설정은 통화에 다시 들어오면 적용돼요.");
      return;
    }
    try {
      await track.restartTrack(microphoneOptions(useAudio.getState().input));
    } catch {
      if (currentTrack())
        await disableMicrophone(
          room,
          "잡음 제거를 변경하다 마이크 연결이 끊겼어요. 입력 장치를 다시 선택해 주세요.",
        );
      return;
    }
    if (currentTrack() && !applied())
      warn("통화 마이크의 잡음 제거 변경을 확인할 수 없어요.");
  } finally {
    if (current === room) useAudio.setState({ busy: false });
  }
}
export function level(name: "send" | "listen" | "threshold", value: number) {
  save({ [name]: value });
}
export const outputSupported = () =>
  typeof AudioContext !== "undefined" && "setSinkId" in AudioContext.prototype;
let current: Room | undefined;
export async function selectDevice(kind: "input" | "output", id: string) {
  if (useAudio.getState().busy) return;
  const room = current;
  const previous = useAudio.getState().input;
  useAudio.setState({ busy: true, notice: "" });
  try {
    if (
      room &&
      !(await room.switchActiveDevice(
        kind === "input" ? "audioinput" : "audiooutput",
        id || "default",
        !!id,
      ))
    )
      throw Error();
    if (current === room) save({ [kind]: id });
  } catch {
    if (!room || current !== room) return;
    if (kind === "output") {
      warn("장치를 바꾸지 못했어요. 연결과 권한을 확인해 주세요.");
      return;
    }
    // LiveKit은 새 입력을 열기 전에 이전 캡처를 중단하므로 저장값만 유지해선 복구되지 않는다.
    const restored = await room
      .switchActiveDevice("audioinput", previous || "default", !!previous)
      .catch(() => false);
    if (current !== room) return;
    if (restored) {
      warn(
        "마이크를 바꾸지 못해 이전 장치로 돌아갔어요. 연결과 권한을 확인해 주세요.",
      );
      return;
    }
    await disableMicrophone(
      room,
      "이전 마이크도 복구하지 못해 마이크를 껐어요. 입력 장치를 다시 선택해 주세요.",
    );
  } finally {
    if (current === room) useAudio.setState({ busy: false });
  }
}
async function disableMicrophone(room: Room, message: string) {
  try {
    await room.localParticipant.setMicrophoneEnabled(false);
    if (current === room) warn(message);
  } catch {
    if (current === room)
      warn(
        "마이크 연결과 음소거 상태를 확인할 수 없어요. 통화에 다시 연결해 주세요.",
      );
  }
}
export function callVolume() {
  const { monitoring, deafened, listen } = useAudio.getState();
  return monitoring || deafened ? 0 : listen / 100;
}
export function bindAudio(room: Room, refresh: () => void) {
  current = room;
  useAudio.setState({ busy: false, notice: "" });
  const { output } = useAudio.getState();
  if (output && outputSupported()) void selectDevice("output", output);
  const unsub = useAudio.subscribe((state, last) => {
    if (
      state.listen !== last.listen ||
      state.monitoring !== last.monitoring ||
      state.deafened !== last.deafened
    )
      refresh();
  });
  async function devices() {
    if (current !== room) return;
    const list = await navigator.mediaDevices
      .enumerateDevices()
      .catch(() => null);
    if (!list || current !== room) return;
    const { input, output } = useAudio.getState();
    if (
      input &&
      !list.some((d) => d.kind === "audioinput" && d.deviceId === input)
    ) {
      await disableMicrophone(
        room,
        "마이크 연결이 끊겼어요. 입력 장치를 다시 선택해 주세요.",
      );
      return;
    }
    if (
      output &&
      !list.some((d) => d.kind === "audiooutput" && d.deviceId === output)
    )
      warn("출력 장치를 다시 선택해 주세요.");
  }
  navigator.mediaDevices?.addEventListener?.("devicechange", devices);
  return () => {
    unsub();
    if (current === room) {
      current = undefined;
      useAudio.setState({ busy: false, notice: "" });
    }
    navigator.mediaDevices?.removeEventListener?.("devicechange", devices);
  };
}

export function rms(samples: Float32Array) {
  let sum = 0;
  for (const sample of samples) sum += sample * sample;
  return Math.sqrt(sum / samples.length);
}
export function thresholdPower(threshold: number) {
  return threshold === 0 ? 0 : 10 ** ((-65 + threshold * 0.55) / 20);
}
export function aboveThreshold(energy: number, threshold: number) {
  return energy >= thresholdPower(threshold);
}
const modules = new WeakMap<AudioContext, Promise<void>>();
function controls({ send, threshold, autoNoise }: Settings, report: boolean) {
  return {
    send: send / 100,
    report,
    manual: autoNoise ? 0 : thresholdPower(threshold),
    auto: autoNoise,
  };
}
export async function connectInput(
  ctx: AudioContext,
  src: AudioNode,
  out: AudioNode,
  onThreshold?: (value: number) => void,
) {
  let node: AudioWorkletNode;
  try {
    let loading = modules.get(ctx);
    if (!loading) {
      loading = ctx.audioWorklet.addModule(processorUrl);
      modules.set(ctx, loading);
    }
    await loading;
    node = new AudioWorkletNode(ctx, "pingpong-input", {
      processorOptions: controls(useAudio.getState(), !!onThreshold),
      channelCount: 1,
      channelCountMode: "explicit",
      outputChannelCount: [1],
    });
  } catch {
    modules.delete(ctx);
    return manualInput(ctx, src, out);
  }
  if (onThreshold) node.port.onmessage = ({ data }) => onThreshold(data);
  const unsubscribe = useAudio.subscribe((state) =>
    node.port.postMessage(controls(state, !!onThreshold)),
  );
  src.connect(node).connect(out);
  function release() {
    unsubscribe();
    node.onprocessorerror = null;
    node.port.postMessage(null);
    node.port.onmessage = null;
    node.port.close();
    node.disconnect();
    src.disconnect();
  }
  let cleanup = release;
  node.onprocessorerror = () => {
    release();
    onThreshold?.(0);
    cleanup = manualInput(ctx, src, out);
  };
  return () => cleanup();
}

function manualInput(ctx: AudioContext, src: AudioNode, out: AudioNode) {
  warn(
    "고급 입력 처리를 사용할 수 없어 기본 처리로 전환했어요. 수동 입력 기준은 수동 모드에서만 적용돼요.",
  );
  const meter = ctx.createAnalyser();
  meter.fftSize = 2048;
  const data = new Float32Array(meter.fftSize);
  const gain = ctx.createGain();
  gain.gain.value = 0;
  src.connect(meter).connect(gain).connect(out);
  let until = 0;
  function tick() {
    const { threshold, send, autoNoise } = useAudio.getState();
    meter.getFloatTimeDomainData(data);
    if (autoNoise || aboveThreshold(rms(data), threshold))
      until = ctx.currentTime + 0.18;
    gain.gain.setTargetAtTime(
      ctx.currentTime < until ? send / 100 : 0,
      ctx.currentTime,
      0.005,
    );
  }
  tick();
  const timer = setInterval(tick, 20);
  return () => {
    clearInterval(timer);
    src.disconnect();
    meter.disconnect();
    gain.disconnect();
  };
}

/** 첫 음절을 보존하는 버퍼 때문에 마이크 소리가 늦게 나가는 시간. 입력 기준을 쓰지 않으면 버퍼를 거치지 않는다. */
export function microphoneDelayMs() {
  const { autoNoise, threshold } = useAudio.getState();
  return autoNoise || threshold > 0 ? 30 : 0;
}

function microphoneProcessor() {
  let release = () => {};
  return {
    name: "pingpong-input",
    processedTrack: undefined as MediaStreamTrack | undefined,
    async init({ track, audioContext: ctx }: AudioProcessorOptions) {
      const src = ctx.createMediaStreamSource(new MediaStream([track]));
      const out = ctx.createMediaStreamDestination();
      // 통화 트랙은 유지하되 테스트 음성이 30ms 버퍼에 남지 않도록 처리 전에 차단한다.
      const input = ctx.createGain();
      input.gain.value = 0;
      src.connect(input);
      const disconnect = await connectInput(ctx, input, out);
      function sync() {
        input.gain.value = useAudio.getState().monitoring ? 0 : 1;
      }
      sync();
      const unsubscribe = useAudio.subscribe(sync);
      this.processedTrack = out.stream.getAudioTracks()[0];
      release = () => {
        unsubscribe();
        src.disconnect();
        disconnect();
        out.stream.getTracks().forEach((t) => t.stop());
      };
    },
    async restart(options: AudioProcessorOptions) {
      release();
      await this.init(options);
    },
    async destroy() {
      release();
    },
  };
}
// 장치 선택만 필수로 지정한다. 브라우저가 지원하지 않는 음성 처리는 건너뛴다.
export function microphoneOptions(input: string) {
  return {
    noiseSuppression: useAudio.getState().suppression,
    echoCancellation: true,
    autoGainControl: true,
    voiceIsolation: useAudio.getState().suppression,
    ...(input ? { deviceId: { exact: input } } : {}),
  };
}

export async function microphone(room: Room, on: boolean) {
  const { Track, isAudioTrack } = await import("livekit-client");
  if (current !== room) return;
  const local = room.localParticipant;
  if (!on || local.getTrackPublication(Track.Source.Microphone)) {
    await local.setMicrophoneEnabled(on);
    return;
  }
  const { input } = useAudio.getState();
  const [track] = await local.createTracks({
    audio: microphoneOptions(input),
    video: false,
  });
  try {
    if (
      !isAudioTrack(track) ||
      current !== room ||
      useAudio.getState().input !== input
    )
      throw Error();
    if (input && track.mediaStreamTrack.getSettings().deviceId !== input) {
      warn("저장한 마이크를 찾지 못했어요. 입력 장치를 다시 선택해 주세요.");
      throw Error("input device changed");
    }
    await track.setProcessor(microphoneProcessor());
    if (current !== room || useAudio.getState().input !== input) throw Error();
    await local.publishTrack(track);
  } catch (error) {
    track.stop();
    throw error;
  }
}
