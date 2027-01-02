import { useEffect, useRef, useState } from "react";
import { monitorRecording, type SpeechMeter } from "./monitorRecording";
import { decodeClip } from "./recording";

export const recordingSeconds = 12;

export function useRecording() {
  const [busy, setBusy] = useState(false);
  const [meter, setMeter] = useState<SpeechMeter | null>(null);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [recording, setRecording] = useState(false);
  const [error, setError] = useState("");
  const active = useRef<AbortController | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  useEffect(() => () => active.current?.abort(), []);

  function stop() {
    if (recorder.current?.state === "recording") recorder.current.stop();
  }
  function cancel() {
    active.current?.abort();
    active.current = null;
    recorder.current = null;
    setBusy(false);
    setRecording(false);
  }
  async function start() {
    if (active.current) return;
    const controller = new AbortController();
    const { signal } = controller;
    active.current = controller;
    setElapsedMs(0);
    setMeter(null);
    setBusy(true);
    setError("");
    try {
      if (
        !window.MediaRecorder ||
        !window.OfflineAudioContext ||
        !navigator.mediaDevices?.getUserMedia
      )
        throw new Error("UNSUPPORTED");
      // 권한 창을 방치해도 화면이 계속 잠기지 않게 한다. 나중에 열린 스트림도 아래에서 닫는다.
      const permissionTimer = window.setTimeout(() => {
        if (active.current !== controller || signal.aborted) return;
        cancel();
        setError(
          "마이크 응답이 없어요. 브라우저 권한과 연결을 확인하고 다시 시도해 주세요.",
        );
      }, 15000);
      signal.addEventListener("abort", () => clearTimeout(permissionTimer), {
        once: true,
      });
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1 },
        video: false,
      });
      clearTimeout(permissionTimer);
      const release = () => stream.getTracks().forEach((t) => t.stop());
      if (signal.aborted) {
        release();
        return;
      }
      signal.addEventListener("abort", release, { once: true });
      const device = new MediaRecorder(stream);
      // 마이크 연결이 끊겨 브라우저가 녹음을 끝낸 경우에는 일부 녹음을 전송하지 않는다.
      for (const track of stream.getAudioTracks()) {
        track.addEventListener(
          "ended",
          () => {
            if (signal.aborted) return;
            cancel();
            setError("마이크 연결이 끊겼어요. 다시 연결하고 녹음해 주세요.");
          },
          { signal },
        );
      }
      const limit = recordingSeconds * 1000;
      recorder.current = device;
      const parts: Blob[] = [];
      const monitor = new AbortController();
      const blob = await new Promise<Blob>((resolve, reject) => {
        device.ondataavailable = (e) => parts.push(e.data);
        device.onerror = () => reject(new Error("DEVICE_ERROR"));
        device.onstop = () => {
          monitor.abort();
          resolve(new Blob(parts, { type: device.mimeType }));
        };
        device.start();
        setRecording(true);
        void monitorRecording(stream, monitor.signal, setMeter, () => {
          if (device.state === "recording") device.stop();
        });
        const startedAt = performance.now();
        const clock = window.setInterval(() => {
          setElapsedMs(Math.min(limit, performance.now() - startedAt));
        }, 100);
        const timer = window.setTimeout(stop, limit);
        const deadline = window.setTimeout(
          () => reject(new Error("NO_RESPONSE")),
          limit + 3000,
        );
        signal.addEventListener(
          "abort",
          () => {
            monitor.abort();
            clearInterval(clock);
            clearTimeout(timer);
            clearTimeout(deadline);
            if (device.state === "recording") device.stop();
          },
          { once: true },
        );
      });
      release();
      if (signal.aborted) return;
      setRecording(false);
      const clip = await decodeClip(blob);
      if (signal.aborted) return;
      return clip;
    } catch (e) {
      if (!signal.aborted)
        setError(
          e instanceof Error && e.message === "UNSUPPORTED"
            ? "HTTPS 또는 녹음이 지원되는 브라우저에서 다시 시도해 주세요."
            : e instanceof Error && e.message === "TOO_SHORT"
              ? "녹음이 너무 짧아요. 2초 이상 말해 주세요."
              : e instanceof Error && e.message === "NO_INPUT"
                ? "목소리가 잘 들리지 않아요. 마이크에 조금 더 가까이 말해 주세요."
                : "녹음을 확인할 수 없어요. 마이크 권한과 음소거를 확인한 뒤 다시 말해 주세요.",
        );
    } finally {
      if (active.current === controller) {
        controller.abort();
        active.current = null;
        recorder.current = null;
        setRecording(false);
        setBusy(false);
      }
    }
  }
  return {
    elapsedMs,
    meter,
    busy,
    recording,
    cancel,
    start,
    stop,
    error,
  };
}
