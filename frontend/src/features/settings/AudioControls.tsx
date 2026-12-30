import { useEffect, useState, useRef, type ReactNode } from "react";
import { SpeakerTest } from "../voice/SpeakerTest";
import {
  level,
  outputSupported,
  rms,
  selectDevice,
  useAudio,
  connectInput,
  microphoneOptions,
  setAutoNoise,
} from "../call/audioSettings";
export function AudioControls({ children }: { children: ReactNode }) {
  const state = useAudio();
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [error, setError] = useState("");
  const [testing, setTesting] = useState(false);
  const [suppression, setSuppression] = useState("");
  const [power, setPower] = useState(0);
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
    navigator.mediaDevices?.addEventListener?.("devicechange", refresh);
    return () => {
      active = false;
      stop.current();
      navigator.mediaDevices?.removeEventListener?.("devicechange", refresh);
    };
  }, []);
  async function test() {
    stop.current();
    setError("");
    if (!window.AudioContext) {
      setError("마이크 테스트를 지원하지 않아요.");
      return;
    }
    let ctx: AudioContext;
    try {
      ctx = new AudioContext();
    } catch {
      setError("오디오를 시작하지 못했어요. 기기 소리 설정을 확인해 주세요.");
      return;
    }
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
      setPower(0);
      setTesting(false);
    };
    stop.current = finish;
    try {
      await ctx.resume();
      if (ended) return;

      stream = await navigator.mediaDevices.getUserMedia({
        audio: microphoneOptions(state.input),
      });
      if (ended) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const list = await navigator.mediaDevices.enumerateDevices();
      if (ended) return;
      setDevices(list);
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
        setPower(rms(data));
      }, 50);
    } catch {
      if (!ended) setError("선택한 장치와 접근 권한을 확인해 주세요.");
      finish();
    }
  }
  function device(kind: "input" | "output") {
    const list = devices.filter((d) => d.kind === "audio" + kind && d.deviceId);
    const id = state[kind];
    return (
      <label className="fld">
        {kind === "input" ? "마이크" : "스피커 또는 헤드셋"}
        <select
          className="rev-input"
          aria-label={kind === "input" ? "마이크" : "스피커 또는 헤드셋"}
          disabled={state.busy || (kind === "output" && !outputSupported())}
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
  function slider(name: "send" | "listen" | "threshold", label: string) {
    return (
      <label className="fld">
        <span className="lb">{label}</span>
        <span className="row">
          <input
            type="range"
            className="grow"
            style={{ accentColor: "var(--ac)", minWidth: 0 }}
            aria-label={label}
            value={state[name]}
            onChange={(e) => level(name, e.target.valueAsNumber)}
          />
          <span className="num sm">{state[name]}%</span>
        </span>
      </label>
    );
  }
  // 작은 입력도 표시하도록 -90dB부터 0dB까지 24단계로 나눈다.
  const bars = Math.max(
    0,
    Math.min(24, Math.round(((20 * Math.log10(power) + 90) * 24) / 90)),
  );
  return (
    <div className="col g16">
      <section className="pp-stack">
        <div className="pp-row">
          <div>
            <b>잡음 제거</b>
            <p className="pp-note">키보드와 주변 소음을 줄여요.</p>
          </div>
          <button
            type="button"
            className="sy-toggle"
            onClick={(event) => {
              event.stopPropagation();
              setAutoNoise(!state.autoNoise);
            }}
            role="switch"
            aria-label="잡음 제거"
            aria-checked={state.autoNoise}
          >
            <span>잡음 제거</span>
            <i />
          </button>
        </div>
        {children}
      </section>
      <div
        className="two"
        style={{
          gap: 24,
          gridTemplateColumns: "repeat(auto-fit,minmax(min(200px,100%),1fr))",
        }}
      >
        <div className="col g16">
          {device("input")}
          {slider("send", "마이크 음량")}
        </div>
        <div className="col g16">
          {device("output")}
          {!outputSupported() && (
            <small>스피커는 시스템 소리 설정에서 선택해 주세요.</small>
          )}
          {slider("listen", "전체 출력 음량")}
        </div>
      </div>
      {slider("threshold", "입력 감도")}
      <div
        className="meter"
        role="meter"
        aria-label="입력 크기"
        aria-valuemin={0}
        aria-valuemax={24}
        aria-valuenow={bars}
      >
        {Array.from({ length: 24 }, (_, i) => (
          <i key={i} className={i < bars ? "f" : ""} />
        ))}
      </div>
      <div className="row" style={{ flexWrap: "wrap" }}>
        <button
          className="btn"
          type="button"
          onClick={() => (testing ? stop.current() : void test())}
        >
          {testing ? "테스트 중지" : "마이크 테스트"}
        </button>
        <SpeakerTest
          output={state.output}
          volume={state.listen}
          disabled={testing}
        />
      </div>
      {testing && (
        <p role="status" className="mut sm">
          기기 소음 억제 · {suppression}
        </p>
      )}
      {(error || state.notice) && <p role="alert">{error || state.notice}</p>}
    </div>
  );
}
