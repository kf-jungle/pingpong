import { useDisplay } from "../../shared/display/language";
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
  suppressionMatches,
  thresholdPower,
} from "../call/audioSettings";
export function AudioControls({ children }: { children: ReactNode }) {
  const { t: tr } = useDisplay();
  const state = useAudio();
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [error, setError] = useState("");
  const [playing, setPlaying] = useState(false);
  const [interrupted, setInterrupted] = useState(false);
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
    let paused = false;
    let inputId = "";
    let outputId = "";
    function interrupt() {
      if (ended || paused) return;
      paused = true;
      clearInterval(timer);
      stream?.getTracks().forEach((t) => t.stop());
      monitor.disconnect();
      setLimit(0);
      setPower(0);
      setInterrupted(true);
      setError(
        "테스트 장치 연결이 끊겨 재생을 멈췄어요. 테스트를 종료하면 통화가 재개돼요.",
      );
    }
    async function checkDevices() {
      const list = await navigator.mediaDevices
        .enumerateDevices()
        .catch(() => null);
      if (!list || ended || paused) return;
      if (
        (inputId &&
          !list.some(
            (d) => d.kind === "audioinput" && d.deviceId === inputId,
          )) ||
        (outputId &&
          !list.some(
            (d) => d.kind === "audiooutput" && d.deviceId === outputId,
          ))
      )
        interrupt();
    }
    const finish = () => {
      if (ended) return;
      ended = true;
      clearInterval(timer);
      monitor.disconnect();
      unsubscribe();
      navigator.mediaDevices?.removeEventListener?.(
        "devicechange",
        checkDevices,
      );
      window.removeEventListener("pagehide", finish);
      unwatch?.();
      disconnect?.();
      setLimit(0);
      stream?.getTracks().forEach((t) => t.stop());
      void ctx.close();
      setPower(0);
      useAudio.setState({ monitoring: false });
      setTesting(false);
      if (paused) setError("");
      setInterrupted(false);
    };
    stop.current = finish;
    window.addEventListener("pagehide", finish);
    try {
      await ctx.resume();
      if (ended) return;

      if (state.output && "setSinkId" in ctx) {
        outputId = state.output;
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
      let track = stream.getAudioTracks()[0];
      inputId = track.getSettings().deviceId || state.input;
      navigator.mediaDevices.addEventListener("devicechange", checkDevices);
      void checkDevices();
      track.addEventListener("ended", interrupt, { once: true });
      const input = ctx.createGain();
      let source = ctx.createMediaStreamSource(stream);
      source.connect(input);
      disconnect = await connectInput(ctx, input, analyser, setLimit);
      if (ended) {
        disconnect();
        return;
      }
      const data = new Float32Array(analyser.fftSize);
      if (paused || track.readyState === "ended") {
        interrupt();
        return;
      }
      // 테스트를 종료하지 않고 캡처만 교체한다. 늦게 도착한 이전 요청은 즉시 해제한다.
      let version = 0;
      async function updateSuppression(enabled: boolean) {
        const request = ++version;
        if (ended || paused) return;
        // Chrome은 같은 장치가 열려 있으면 이전 캡처 설정을 재사용한다.
        track.removeEventListener("ended", interrupt);
        source.disconnect();
        track.stop();
        if (useAudio.getState().busy) return;
        try {
          const next = await navigator.mediaDevices.getUserMedia({
            audio: microphoneOptions(inputId),
          });
          if (ended || paused || version !== request) {
            next.getTracks().forEach((t) => t.stop());
            return;
          }
          stream = next;
          track = next.getAudioTracks()[0];
          track.addEventListener("ended", interrupt, { once: true });
          source = ctx.createMediaStreamSource(next);
          source.connect(input);
          setError(
            suppressionMatches(track.getSettings(), enabled)
              ? ""
              : "테스트 마이크의 잡음 제거 변경을 확인할 수 없어요.",
          );
        } catch {
          if (!ended && !paused && version === request) {
            interrupt();
            setError(
              "테스트 마이크를 다시 열지 못했어요. 테스트를 종료하면 통화가 재개돼요.",
            );
          }
        }
      }
      unwatch = useAudio.subscribe((next, prev) => {
        if (
          next.suppression !== prev.suppression ||
          (prev.busy && !next.busy && track.readyState === "ended")
        )
          void updateSuppression(next.suppression);
      });
      if (state.suppression !== useAudio.getState().suppression)
        void updateSuppression(useAudio.getState().suppression);
      analyser.connect(monitor).connect(ctx.destination);
      timer = window.setInterval(() => {
        if (track.readyState === "ended") {
          setSuppression("변경 중");
          return;
        }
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
        {kind === "input" ? tr("마이크") : tr("스피커 또는 헤드셋")}
        <select
          className="rev-input"
          aria-label={
            kind === "input" ? tr("마이크") : tr("스피커 또는 헤드셋")
          }
          disabled={state.busy || (kind === "output" && !outputSupported())}
          value={id}
          onChange={(e) => {
            stop.current();
            void selectDevice(kind, e.target.value);
          }}
        >
          <option value="">{tr("시스템 기본 장치")}</option>
          {id && !list.some((d) => d.deviceId === id) && (
            <option value={id} disabled>
              {tr("연결 또는 권한 확인 필요")}
            </option>
          )}
          {list
            .filter((d) => d.deviceId !== "default")
            .map((d, i) => (
              <option value={d.deviceId} key={d.deviceId}>
                {d.label || tr("장치") + " " + (i + 1)}
              </option>
            ))}
        </select>
      </label>
    );
  }
  function slider(name: "send" | "listen" | "threshold", label: string) {
    return (
      <label className="fld">
        <span className="lb">{tr(label)}</span>
        <span className="row">
          <input
            type="range"
            className="grow"
            style={{ accentColor: "var(--ac)", minWidth: 0 }}
            aria-label={tr(label)}
            value={state[name]}
            onChange={(e) => level(name, e.target.valueAsNumber)}
          />
          <span className="num sm">
            {name === "threshold"
              ? state.threshold
                ? Math.round(20 * Math.log10(thresholdPower(state.threshold))) +
                  " dB"
                : tr("제한 없음")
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
            <b>{tr("잡음 제거")}</b>
            <p className="pp-note">
              {tr("기기에서 지원하는 소음 억제를 사용해요.")}
            </p>
          </div>
          <button
            type="button"
            className="sy-toggle"
            onClick={(event) => {
              event.stopPropagation();
              void setDeviceSuppression(!state.suppression);
            }}
            role="switch"
            disabled={state.busy || interrupted}
            aria-label={tr("잡음 제거")}
            aria-checked={state.suppression}
          >
            <span>{tr("잡음 제거")}</span>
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
            <small>{tr("스피커는 시스템 소리 설정에서 선택해 주세요.")}</small>
          )}
          {slider("listen", "전체 출력 음량")}
        </div>
      </div>
      <div className="pp-row">
        <div>
          <b>{tr("자동 입력 감도")}</b>
          <p className="pp-note">
            {state.autoNoise
              ? tr("주변 소리에 맞춰 입력 기준을 조절해요.")
              : tr("기준을 높이면 더 큰 소리만 전달돼요.")}
          </p>
        </div>
        <button
          type="button"
          className="sy-toggle"
          role="switch"
          aria-label={tr("자동 입력 감도")}
          aria-checked={state.autoNoise}
          onClick={() => {
            setLimit(0);
            setAutoNoise(!state.autoNoise);
          }}
        >
          <span>{tr("자동 입력 감도")}</span>
          <i />
        </button>
      </div>
      {!state.autoNoise && slider("threshold", "입력 감도")}
      {testing && state.autoNoise && limit > 0 && state.send > 0 && (
        <span className="mut sm">
          {tr("자동 입력 기준")} {Math.round(20 * Math.log10(limit))} dB
        </span>
      )}
      <div
        className="meter"
        role="meter"
        aria-label={tr("입력 크기")}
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
          {interrupted
            ? tr("테스트 종료")
            : testing
              ? tr("테스트 중지")
              : tr("마이크 테스트")}
        </button>
        <SpeakerTest
          output={state.output}
          volume={state.listen}
          disabled={testing}
          onPlaying={setPlaying}
        />
      </div>
      <p className="pp-note">
        {tr(
          "테스트 중에는 통화 송수신을 잠시 멈추고 내 목소리만 들려드려요. 소리가 울리지 않도록 헤드셋을 사용해 주세요.",
        )}
      </p>
      {testing && !interrupted && (
        <p role="status" className="mut sm">
          {tr("기기 소음 억제 ·")} {suppression}
        </p>
      )}
      {(error || state.notice) && (
        <p role="alert">{tr(error) || tr(state.notice)}</p>
      )}
    </div>
  );
}
