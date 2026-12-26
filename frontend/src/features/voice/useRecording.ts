import { useEffect, useRef, useState } from "react";
import { decodeClip } from "./recording";

export function useRecording(count: number) {
  const [clips, setClips] = useState<(Float32Array | null)[]>(
    Array(count).fill(null),
  );
  const [index, setIndex] = useState<number | null>(null);
  const [recording, setRecording] = useState(false);
  const [error, setError] = useState("");
  const active = useRef<AbortController | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  useEffect(() => () => active.current?.abort(), []);

  function replace(i: number, clip: Float32Array | null) {
    setClips((previous) =>
      previous.map((value, j) => (j === i ? clip : value)),
    );
  }
  function stop() {
    if (recorder.current?.state === "recording") recorder.current.stop();
  }
  function cancel() {
    active.current?.abort();
    active.current = null;
    recorder.current = null;
    setIndex(null);
    setRecording(false);
  }
  function reset() {
    cancel();
    setClips(Array(count).fill(null));
    setError("");
  }
  async function start(i: number) {
    if (active.current) return;
    const controller = new AbortController();
    const { signal } = controller;
    active.current = controller;
    setIndex(i);
    setError("");
    try {
      if (
        !window.MediaRecorder ||
        !window.OfflineAudioContext ||
        !navigator.mediaDevices?.getUserMedia
      )
        throw new Error("UNSUPPORTED");
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1 },
        video: false,
      });
      const release = () => stream.getTracks().forEach((t) => t.stop());
      if (signal.aborted) {
        release();
        return;
      }
      signal.addEventListener("abort", release, { once: true });
      const device = new MediaRecorder(stream);
      recorder.current = device;
      const parts: Blob[] = [];
      const blob = await new Promise<Blob>((resolve, reject) => {
        device.ondataavailable = (e) => parts.push(e.data);
        device.onerror = () => reject(new Error("DEVICE_ERROR"));
        device.onstop = () =>
          resolve(new Blob(parts, { type: device.mimeType }));
        device.start();
        setRecording(true);
        const timer = window.setTimeout(stop, 12000);
        signal.addEventListener(
          "abort",
          () => {
            clearTimeout(timer);
            if (device.state === "recording") device.stop();
          },
          { once: true },
        );
      });
      release();
      if (signal.aborted) return;
      setRecording(false);
      const clip = await decodeClip(blob);
      if (!signal.aborted) replace(i, clip);
    } catch (e) {
      if (!signal.aborted)
        setError(
          e instanceof Error && e.message === "UNSUPPORTED"
            ? "HTTPS 또는 녹음이 지원되는 브라우저에서 다시 시도해 주세요."
            : "녹음을 확인할 수 없어요. 마이크 권한과 음소거를 확인하고 문장을 다시 읽어 주세요.",
        );
    } finally {
      if (active.current === controller) {
        controller.abort();
        active.current = null;
        recorder.current = null;
        setRecording(false);
        setIndex(null);
      }
    }
  }
  return {
    clips,
    index,
    recording,
    cancel,
    start,
    stop,
    reset,
    error,
    remove: (i: number) => replace(i, null),
  };
}
