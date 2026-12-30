import { useEffect, useRef, useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import { RoomDialog } from "../room/RoomDialog";
import {
  level,
  outputSupported,
  rms,
  selectDevice,
  useAudio,
  connectInput,
  microphoneOptions,
  setAutoNoise,
} from "./audioSettings";
import "./audioSettings.css";

export function AudioSettingsButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        <SlidersHorizontal size={17} aria-hidden />
        오디오 설정
      </button>
      {open && (
        <RoomDialog title="오디오 설정" close={() => setOpen(false)}>
          <Controls />
        </RoomDialog>
      )}
    </>
  );
}
function Controls() {
  const state = useAudio();
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [error, setError] = useState("");
  const [testing, setTesting] = useState(false);
  const [suppression, setSuppression] = useState("");
  const meter = useRef<HTMLMeterElement>(null);
  const stop = useRef(() => {});
  useEffect(() => {
    let active = true;
    async function refresh() {
      try {
        const list = await navigator.mediaDevices.enumerateDevices();
        if (active) setDevices(list);
      } catch {
        if (active)
          setError("장치 목록을 읽을 수 없어요. 권한을 확인해 주세요.");
      }
    }
    void refresh();
    navigator.mediaDevices?.addEventListener("devicechange", refresh);
    return () => {
      active = false;
      stop.current();
      navigator.mediaDevices?.removeEventListener("devicechange", refresh);
    };
  }, []);
  async function test(input: boolean) {
    stop.current();
    setError("");
    const ctx = new AudioContext();
    let stream: MediaStream | undefined;
    let timer = 0;
    let disconnect: (() => void) | undefined;
    let ended = false;
    const finish = () => {
      if (ended) return;
      ended = true;
      clearInterval(timer);
      disconnect?.();
      stream?.getTracks().forEach((t) => t.stop());
      void ctx.close();
      if (meter.current) meter.current.value = 0;
      setTesting(false);
    };
    stop.current = finish;
    try {
      await ctx.resume();
      if (ended) return;
      if (input) {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: microphoneOptions(state.input),
        });
        if (ended) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        setDevices(await navigator.mediaDevices.enumerateDevices());
        if (ended) return;
        const analyser = ctx.createAnalyser();
        disconnect = await connectInput(
          ctx,
          ctx.createMediaStreamSource(stream),
          analyser,
        );
        if (ended) {
          disconnect();
          return;
        }
        const data = new Float32Array(analyser.fftSize);
        const settings = stream.getAudioTracks()[0].getSettings();
        const isolation =
          "voiceIsolation" in settings && settings.voiceIsolation === true;
        setSuppression(
          isolation
            ? "음성 분리 적용 중"
            : settings.noiseSuppression === undefined
              ? "적용 여부 확인 불가"
              : settings.noiseSuppression
                ? "적용 중"
                : "꺼짐",
        );
        setTesting(true);
        timer = window.setInterval(() => {
          analyser.getFloatTimeDomainData(data);
          if (meter.current) meter.current.value = rms(data) * 10;
        }, 50);
      } else {
        if (state.output && outputSupported())
          await (
            ctx as AudioContext & { setSinkId(id: string): Promise<void> }
          ).setSinkId(state.output);
        if (ended) return;
        const tone = ctx.createOscillator(),
          gain = ctx.createGain();
        gain.gain.value = (0.06 * state.listen) / 100;
        tone.connect(gain).connect(ctx.destination);
        tone.onended = finish;
        tone.start();
        tone.stop(ctx.currentTime + 0.45);
      }
    } catch {
      if (!ended) setError("선택한 장치와 접근 권한을 확인해 주세요.");
      finish();
    }
  }
  function device(kind: "input" | "output") {
    const list = devices.filter((d) => d.kind === "audio" + kind && d.deviceId);
    const id = state[kind];
    return (
      <label>
        {kind === "input" ? "마이크" : "스피커 · 헤드셋"}
        <select
          disabled={state.busy}
          value={id}
          onChange={(e) => {
            stop.current();
            void selectDevice(kind, e.target.value);
          }}
        >
          <option value="">시스템 기본 장치</option>
          {id && !list.some((d) => d.deviceId === id) && (
            <option value={id} disabled>
              연결 또는 권한 확인 필요
            </option>
          )}
          {list
            .filter((d) => d.deviceId !== "default")
            .map((d, i) => (
              <option value={d.deviceId} key={d.deviceId}>
                {d.label || "장치 " + (i + 1)}
              </option>
            ))}
        </select>
      </label>
    );
  }
  function slider(name: "send" | "threshold" | "listen", label: string) {
    return (
      <label>
        {label}
        <output>{state[name]}%</output>
        <input
          type="range"
          aria-label={label}
          min="0"
          max="100"
          value={state[name]}
          onChange={(e) => level(name, e.target.valueAsNumber)}
        />
      </label>
    );
  }
  return (
    <div className="pp-audio">
      {device("input")}
      {slider("send", "입력 음량")}
      {slider("threshold", "입력 감지 기준")}
      <label>
        자동 소음 보정
        <input
          type="checkbox"
          checked={state.autoNoise}
          onChange={(e) => setAutoNoise(e.target.checked)}
        />
      </label>
      <small>
        주변 소리에 맞춰 작은 소음과 짧은 키보드 소리를 줄여요. 목소리가 작게
        들리면 보정을 꺼 보세요.
      </small>
      <small>
        기준이 높을수록 작은 소리를 줄여요. 마이크 테스트를 허용하면 장치 목록이
        갱신돼요.
      </small>
      <button
        type="button"
        onClick={() => (testing ? stop.current() : void test(true))}
      >
        {testing ? "테스트 중지" : "마이크 테스트"}
      </button>
      {testing && <small role="status">기기 소음 억제 · {suppression}</small>}
      <meter
        aria-label="입력 레벨"
        ref={meter}
        min={0}
        max={1}
        defaultValue={0}
      />
      {outputSupported() ? (
        device("output")
      ) : (
        <small>스피커는 시스템 소리 설정에서 선택해 주세요.</small>
      )}
      {slider("listen", "전체 출력 음량")}
      <button type="button" onClick={() => void test(false)}>
        스피커 테스트
      </button>
      {(error || state.notice) && <p role="alert">{error || state.notice}</p>}
    </div>
  );
}
