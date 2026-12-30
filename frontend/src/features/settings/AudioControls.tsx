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
  setDeviceSuppression,
  watchSuppression,
  thresholdPower,
} from "../call/audioSettings";
export function AudioControls({ children }: { children: ReactNode }) {
  const state = useAudio();
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [error, setError] = useState("");
  const [playing, setPlaying] = useState(false);
  const [testing, setTesting] = useState(false);
  const [suppression, setSuppression] = useState("");
  const [limit, setLimit] = useState(0);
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
    if (useAudio.getState().monitoring) return;
    let ctx: AudioContext;
    try {
      ctx = new AudioContext();
    } catch {
      setError("오디오를 시작하지 못했어요. 기기 소리 설정을 확인해 주세요.");
      return;
    }
    const monitor = ctx.createGain();
    function updateVolume() {
      monitor.gain.value = (useAudio.getState().listen / 100) * 0.35;
    }
    updateVolume();
    const unsubscribe = useAudio.subscribe(updateVolume);
    useAudio.setState({ monitoring: true });
    setTesting(true);
    let stream: MediaStream | undefined;
    let timer = 0;
    let unwatch: (() => void) | undefined;
    let disconnect: (() => void) | undefined;
    let ended = false;
    const finish = () => {
      if (ended) return;
      ended = true;
      clearInterval(timer);
      monitor.disconnect();
      unsubscribe();
      navigator.mediaDevices?.removeEventListener?.("devicechange", finish);
      window.removeEventListener("pagehide", finish);
      unwatch?.();
      disconnect?.();
      setLimit(0);
      stream?.getTracks().forEach((t) => t.stop());
      void ctx.close();
      setPower(0);
      useAudio.setState({ monitoring: false });
      setTesting(false);
    };
    stop.current = finish;
    window.addEventListener("pagehide", finish);
    navigator.mediaDevices?.addEventListener?.("devicechange", finish);
    try {
      await ctx.resume();
      if (ended) return;

      if (state.output && "setSinkId" in ctx) {
        await (
          ctx as AudioContext & { setSinkId(id: string): Promise<void> }
        ).setSinkId(state.output);
        if (ended) return;
      }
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
        setLimit,
      );
      if (ended) {
        disconnect();
        return;
      }
      const data = new Float32Array(analyser.fftSize);
      const track = stream.getAudioTracks()[0];
      unwatch = watchSuppression(track);
      track.addEventListener("ended", finish, { once: true });
      analyser.connect(monitor).connect(ctx.destination);
      timer = window.setInterval(() => {
        const settings = track.getSettings();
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
          <span className="num sm">
            {name === "threshold"
              ? state.threshold
                ? Math.round(20 * Math.log10(thresholdPower(state.threshold))) +
                  " dB"
                : "제한 없음"
              : state[name] + "%"}
          </span>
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
            <p className="pp-note">기기에서 지원하는 소음 억제를 사용해요.</p>
          </div>
          <button
            type="button"
            className="sy-toggle"
            onClick={(event) => {
              event.stopPropagation();
              setDeviceSuppression(!state.suppression);
            }}
            role="switch"
            aria-label="잡음 제거"
            aria-checked={state.suppression}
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
      <div className="pp-row">
        <div>
          <b>자동 입력 감도</b>
          <p className="pp-note">
            {state.autoNoise
              ? "주변 소리에 맞춰 입력 기준을 조절해요."
              : "기준을 높이면 더 큰 소리만 전달돼요."}
          </p>
        </div>
        <button
          type="button"
          className="sy-toggle"
          role="switch"
          aria-label="자동 입력 감도"
          aria-checked={state.autoNoise}
          onClick={() => {
            setLimit(0);
            setAutoNoise(!state.autoNoise);
          }}
        >
          <span>자동 입력 감도</span>
          <i />
        </button>
      </div>
      {!state.autoNoise && slider("threshold", "입력 감도")}
      {testing && state.autoNoise && limit > 0 && state.send > 0 && (
        <span className="mut sm">
          자동 입력 기준 {Math.round(20 * Math.log10(limit))} dB
        </span>
      )}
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
          disabled={playing || (!testing && state.monitoring)}
          onClick={() => (testing ? stop.current() : void test())}
        >
          {testing ? "테스트 중지" : "마이크 테스트"}
        </button>
        <SpeakerTest
          output={state.output}
          volume={state.listen}
          disabled={testing}
          onPlaying={setPlaying}
        />
      </div>
      <p className="pp-note">
        테스트 중에는 통화 송수신을 잠시 멈추고 내 목소리만 들려드려요. 소리가
        울리지 않도록 헤드셋을 사용해 주세요.
      </p>
      {testing && (
        <p role="status" className="mut sm">
          기기 소음 억제 · {suppression}
        </p>
      )}
      {(error || state.notice) && <p role="alert">{error || state.notice}</p>}
    </div>
  );
}
