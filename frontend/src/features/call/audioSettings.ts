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
  autoNoise: z.boolean().default(false),
});
type Settings = z.infer<typeof schema>;
const key = "pingpong.audio.v1";
export function restore(raw: string | null): Settings {
  if (raw)
    try {
      return schema.parse(JSON.parse(raw));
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
  };
}
function read() {
  try {
    return restore(localStorage.getItem(key));
  } catch {
    return restore(null);
  }
}
export const useAudio = create<Settings & { notice: string; busy: boolean }>(
  () => ({ ...read(), notice: "", busy: false }),
);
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
export function level(name: "send" | "listen" | "threshold", value: number) {
  save({ [name]: value });
}
export const outputSupported = () =>
  typeof AudioContext !== "undefined" && "setSinkId" in AudioContext.prototype;
let current: Room | undefined;
export async function selectDevice(kind: "input" | "output", id: string) {
  if (useAudio.getState().busy) return;
  const room = current;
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
    if (current === room)
      warn("장치를 바꾸지 못했어요. 연결과 권한을 확인해 주세요.");
  } finally {
    if (current === room) useAudio.setState({ busy: false });
  }
}
export function bindAudio(room: Room, refresh: () => void) {
  current = room;
  useAudio.setState({ busy: false, notice: "" });
  const { output } = useAudio.getState();
  if (output && outputSupported()) void selectDevice("output", output);
  const unsub = useAudio.subscribe((state, last) => {
    if (state.listen !== last.listen) refresh();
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
      warn("마이크 연결이 끊겼어요. 입력 장치를 다시 선택해 주세요.");
      await room.localParticipant
        .setMicrophoneEnabled(false)
        .catch(() => warn("마이크 상태를 확인해 주세요."));
    }
    if (current !== room) return;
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
function thresholdPower(threshold: number) {
  return threshold === 0 ? 0 : 10 ** ((-65 + threshold * 0.55) / 20);
}
export function aboveThreshold(energy: number, threshold: number) {
  return energy >= thresholdPower(threshold);
}
const modules = new WeakMap<AudioContext, Promise<void>>();
function controls({ send, threshold, autoNoise }: Settings) {
  return {
    send: send / 100,
    manual: thresholdPower(threshold),
    auto: autoNoise,
  };
}
export async function connectInput(
  ctx: AudioContext,
  src: AudioNode,
  out: AudioNode,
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
      processorOptions: controls(useAudio.getState()),
      channelCount: 1,
      channelCountMode: "explicit",
      outputChannelCount: [1],
    });
  } catch {
    modules.delete(ctx);
    return manualInput(ctx, src, out);
  }
  const unsubscribe = useAudio.subscribe((state) =>
    node.port.postMessage(controls(state)),
  );
  src.connect(node).connect(out);
  function release() {
    unsubscribe();
    node.onprocessorerror = null;
    node.port.postMessage(null);
    node.port.close();
    node.disconnect();
    src.disconnect();
  }
  let cleanup = release;
  node.onprocessorerror = () => {
    release();
    cleanup = manualInput(ctx, src, out);
  };
  return () => cleanup();
}

function manualInput(ctx: AudioContext, src: AudioNode, out: AudioNode) {
  warn("자동 소음 보정을 사용할 수 없어 수동 입력 기준만 적용해요.");
  const meter = ctx.createAnalyser();
  meter.fftSize = 2048;
  const data = new Float32Array(meter.fftSize);
  const gain = ctx.createGain();
  gain.gain.value = 0;
  src.connect(meter).connect(gain).connect(out);
  let until = 0;
  function tick() {
    const { threshold, send } = useAudio.getState();
    meter.getFloatTimeDomainData(data);
    if (aboveThreshold(rms(data), threshold)) until = ctx.currentTime + 0.18;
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

function microphoneProcessor() {
  let release = () => {};
  return {
    name: "pingpong-input",
    processedTrack: undefined as MediaStreamTrack | undefined,
    async init({ track, audioContext: ctx }: AudioProcessorOptions) {
      const src = ctx.createMediaStreamSource(new MediaStream([track]));
      const out = ctx.createMediaStreamDestination();
      const disconnect = await connectInput(ctx, src, out);
      this.processedTrack = out.stream.getAudioTracks()[0];
      release = () => {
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
    noiseSuppression: true,
    echoCancellation: true,
    autoGainControl: true,
    voiceIsolation: true,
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
