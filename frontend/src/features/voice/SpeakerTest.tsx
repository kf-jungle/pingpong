import { useDisplay } from "../../shared/display/language";
import { useEffect, useRef, useState } from "react";

export function SpeakerTest({
  disabled = false,
  output = "",
  volume = 100,
  onPlaying,
}: {
  disabled?: boolean;
  output?: string;
  volume?: number;
  onPlaying?: (playing: boolean) => void;
}) {
  const { t } = useDisplay();
  const active = useRef<AbortController | null>(null);
  const [playing, setPlaying] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => () => active.current?.abort(), []);

  async function test() {
    if (active.current || disabled) return;
    const controller = new AbortController();
    active.current = controller;
    const { signal } = controller;
    setPlaying(true);
    onPlaying?.(true);
    setMessage("");
    function finish(success: boolean) {
      if (signal.aborted) return;
      controller.abort();
      active.current = null;
      setPlaying(false);
      onPlaying?.(false);
      setMessage(
        success
          ? "들리지 않으면 기기의 출력 장치와 음량을 확인하고 다시 재생해 주세요."
          : "시험음을 재생할 수 없어요. 브라우저의 소리 설정을 확인해 주세요.",
      );
    }
    try {
      const audio = new AudioContext();
      // 일부 브라우저는 출력 장치가 멈추면 resume 또는 ended를 완료하지 않는다.
      const timer = window.setTimeout(() => finish(false), 5000);
      signal.addEventListener(
        "abort",
        () => {
          clearTimeout(timer);
          void audio.close();
        },
        { once: true },
      );
      if (output && "setSinkId" in audio)
        await (
          audio as AudioContext & { setSinkId(id: string): Promise<void> }
        ).setSinkId(output);
      if (signal.aborted) return;
      await audio.resume();
      if (signal.aborted) return;
      const tone = audio.createOscillator();
      const gain = audio.createGain();
      const now = audio.currentTime;
      tone.frequency.value = 520;
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime((0.08 * volume) / 100, now + 0.04);
      gain.gain.linearRampToValueAtTime(0, now + 0.8);
      tone.connect(gain).connect(audio.destination);
      tone.onended = () => finish(true);
      tone.start();
      tone.stop(now + 0.85);
    } catch {
      finish(false);
    }
  }
  return (
    <div className="col">
      <button
        className="btn"
        type="button"
        disabled={disabled || playing}
        onClick={test}
      >
        {playing ? t("재생 중…") : t("스피커 테스트")}
      </button>
      {message && (
        <p className="mut sm" role="status">
          {t(message)}
        </p>
      )}
    </div>
  );
}
