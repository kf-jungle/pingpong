import processor from "./sampleProcessor?worker&url";
import { SpeechTimer } from "./speechTimer";

export type SpeechMeter = { spokenMs: number; level: number; paused: boolean };

// 녹음기와 같은 스트림에서 시간을 잰다. 분석을 지원하지 않아도 수동 종료는 가능하다.
export async function monitorRecording(
  stream: MediaStream,
  signal: AbortSignal,
  update: (meter: SpeechMeter | null) => void,
  stop: () => void,
) {
  if (!window.AudioContext || !window.AudioWorkletNode) return;
  let context: AudioContext | undefined;
  let node: AudioWorkletNode | undefined;
  const close = () => {
    if (node) {
      node.onprocessorerror = null;
      node.port.onmessage = null;
      node.port.close();
      node.disconnect();
    }
    if (context && context.state !== "closed")
      void context.close().catch(() => undefined);
    signal.removeEventListener("abort", close);
  };
  const fallback = () => {
    close();
    if (!signal.aborted) update(null);
  };
  try {
    context = new AudioContext({ sampleRate: 16000 });
    signal.addEventListener("abort", close, { once: true });
    await Promise.all([
      context.resume(),
      context.audioWorklet.addModule(processor),
    ]);
    if (signal.aborted) return;
    const clock = new SpeechTimer();
    node = new AudioWorkletNode(context, "pingpong-voice-sample", {
      numberOfInputs: 1,
      numberOfOutputs: 0,
      channelCount: 1,
      channelCountMode: "explicit",
    });
    node.onprocessorerror = fallback;
    node.port.onmessage = ({
      data: { frame },
    }: MessageEvent<{ frame: Float32Array }>) => {
      if (signal.aborted) return;
      const { spokenMs, paused, done } = clock.push(frame);
      const rms = Math.sqrt(
        frame.reduce((sum, x) => sum + x * x, 0) / frame.length,
      );
      update({ spokenMs, paused, level: Math.min(100, Math.round(350 * rms)) });
      if (done) {
        close();
        stop();
      }
    };
    context.createMediaStreamSource(stream).connect(node);
  } catch {
    fallback();
  }
}
