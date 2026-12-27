import { useEffect, useRef, useState } from "react";
import { read, update, useDemo } from "../../app/store";
import { missingConsent, type MicStatus } from "./consent";
import { useGo } from "../../app/navigation";

export function microphoneError(error: unknown): MicStatus {
  if (error instanceof DOMException) {
    if (error.name === "NotAllowedError" || error.name === "SecurityError")
      return "denied";
    if (error.name === "NotReadableError" || error.name === "AbortError")
      return "busy";
  }
  return "unavailable";
}

export function useMicrophone() {
  const go = useGo();
  const status = useDemo((s) => s.micStatus);
  const [requesting, setRequesting] = useState(false);
  const [level, setLevel] = useState<number | null>(null);
  const current = useRef<AbortController | null>(null);
  useEffect(() => () => current.current?.abort(), []);
  async function test() {
    if (missingConsent(read().consent).length) {
      go("consent");
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      update({ micStatus: "unsupported" });
      return;
    }
    current.current?.abort();
    const controller = new AbortController();
    current.current = controller;
    const { signal } = controller;
    setRequesting(true);
    setLevel(null);
    update({ micStatus: "idle" });
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: false,
      });
      const release = () => stream.getTracks().forEach((track) => track.stop());
      if (signal.aborted) {
        release();
        return;
      }
      signal.addEventListener("abort", release, { once: true });
      update({ micStatus: "granted" });
      if (go.current === "mic-denied") {
        controller.abort();
        go.back("device-check");
        return;
      }
      // 장치 입력은 이 화면에서만 확인하고 5초 뒤 자동으로 해제한다.
      if (!window.AudioContext) {
        controller.abort();
        return;
      }
      const context = new AudioContext();
      let frame = 0;
      const timer = window.setTimeout(() => {
        controller.abort();
        setLevel(null);
      }, 5000);
      signal.addEventListener(
        "abort",
        () => {
          clearTimeout(timer);
          cancelAnimationFrame(frame);
          void context.close();
        },
        { once: true },
      );
      const analyser = context.createAnalyser();
      context.createMediaStreamSource(stream).connect(analyser);
      const samples = new Float32Array(analyser.fftSize);
      function measure() {
        analyser.getFloatTimeDomainData(samples);
        const rms = Math.sqrt(
          samples.reduce((sum, v) => sum + v * v, 0) / samples.length,
        );
        setLevel(Math.min(100, Math.round(rms * 400)));
        frame = requestAnimationFrame(measure);
      }
      measure();
    } catch (error) {
      if (signal.aborted) return;
      controller.abort();
      const micStatus = microphoneError(error);
      update({ micStatus });
      if (micStatus === "denied" && go.current !== "mic-denied")
        go("mic-denied");
    } finally {
      if (current.current === controller) setRequesting(false);
    }
  }
  return { status, test, requesting, level };
}
