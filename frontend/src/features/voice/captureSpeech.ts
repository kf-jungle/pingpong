import { ConnectionState, Track, type Room } from "livekit-client";
import { useAudio } from "../call/audioSettings";
import { collectionLimit, SpeechSelection } from "./speechSelection";
import { encodeWav } from "./recording";
import processor from "./sampleProcessor?worker&url";

export function remoteSpeech(room: Room) {
  // 통역 트랙은 앱의 발화자 표시에서 제외되므로 에이전트도 포함해 검사한다.
  if (room.activeSpeakers.some((p) => !p.isLocal)) return true;
  for (const participant of room.remoteParticipants.values()) {
    if (participant.isSpeaking) return true;
    for (const publication of participant.audioTrackPublications.values()) {
      const sources =
        publication.track?.receiver?.getSynchronizationSources?.();
      // 수신이 멎어도 브라우저에 마지막 소리의 측정값이 남아 있을 수 있다.
      const now = performance.now();
      if (
        sources?.some(
          (s) => now - s.timestamp < 320 && (s.audioLevel ?? 0) > 0.012,
        )
      )
        return true;
    }
  }
  return false;
}

export async function captureSpeech(
  room: Room,
  signal: AbortSignal,
  progress: (seconds: number) => void,
) {
  signal.throwIfAborted();
  const local = room.localParticipant;
  const microphone = () => local.getTrackPublication(Track.Source.Microphone);
  const track = microphone()?.track?.mediaStreamTrack;
  if (!track || track.kind !== "audio" || !local.isMicrophoneEnabled)
    throw new Error("MIC_OFF");
  const selected = new SpeechSelection();
  const context = new AudioContext({ sampleRate: 16000 });
  let node: AudioWorkletNode | undefined;
  let source: MediaStreamAudioSourceNode | undefined;
  const stop = AbortSignal.any([
    signal,
    AbortSignal.timeout(collectionLimit * 1000),
  ]);
  let rejectStop: (reason: unknown) => void;
  const stopped = new Promise<never>((_, reject) => {
    rejectStop = reject;
  });
  const abort = () => rejectStop(stop.reason);
  stop.addEventListener("abort", abort, { once: true });
  try {
    await Promise.race([
      stopped,
      Promise.all([
        context.resume(),
        context.audioWorklet.addModule(processor),
      ]),
    ]);
    stop.throwIfAborted();
    // 송신 트랙을 분기한다. 통화용 트랙은 중지하거나 교체하지 않는다.
    source = context.createMediaStreamSource(new MediaStream([track]));
    const reader = new AudioWorkletNode(context, "pingpong-voice-sample", {
      numberOfInputs: 1,
      numberOfOutputs: 0,
      channelCount: 1,
      channelCountMode: "explicit",
    });
    node = reader;
    const capture = new Promise<Blob>((resolve, reject) => {
      reader.onprocessorerror = () => reject(new Error("AUDIO_PROCESSOR"));
      let last = 0;
      reader.port.onmessage = ({
        data: { frame, at },
      }: MessageEvent<{ frame: Float32Array; at: number }>) => {
        if (stop.aborted) return;
        const published = microphone();
        if (
          room.state !== ConnectionState.Connected ||
          track.readyState !== "live" ||
          published?.track?.mediaStreamTrack !== track
        ) {
          reject(new Error("TRACK_CHANGED"));
          return;
        }
        // 화면 처리가 밀렸다면 과거의 음소거·상대 발화 상태를 확인할 수 없다.
        const blocked =
          context.state !== "running" ||
          context.currentTime - at > 0.16 ||
          !local.isMicrophoneEnabled ||
          published.isMuted ||
          !track.enabled ||
          track.muted ||
          useAudio.getState().monitoring ||
          remoteSpeech(room);
        const clip = selected.push(frame, blocked);
        if (selected.seconds !== last) {
          last = selected.seconds;
          progress(last);
        }
        if (clip) resolve(encodeWav(clip));
      };
    });
    source.connect(reader);
    return await Promise.race([stopped, capture]);
  } finally {
    stop.removeEventListener("abort", abort);
    source?.disconnect();
    if (node) {
      node.port.onmessage = null;
      node.port.close();
      node.disconnect();
    }
    selected.clear();
    void context.close().catch(() => undefined);
  }
}
