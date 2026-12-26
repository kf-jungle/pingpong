import { useEffect, useRef, useState } from "react";

export function SpeakerTest() {
  const active = useRef<AudioContext | null>(null);
  const [playing, setPlaying] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(
    () => () => {
      const audio = active.current;
      active.current = null;
      if (audio) void audio.close();
    },
    [],
  );

  async function test() {
    if (active.current) return;
    setPlaying(true);
    setMessage("");
    try {
      const audio = new AudioContext();
      active.current = audio;
      await audio.resume();
      if (audio !== active.current) return;
      const tone = audio.createOscillator();
      const volume = audio.createGain();
      const now = audio.currentTime;
      tone.frequency.value = 520;
      volume.gain.setValueAtTime(0, now);
      volume.gain.linearRampToValueAtTime(0.08, now + 0.04);
      volume.gain.linearRampToValueAtTime(0, now + 0.8);
      tone.connect(volume).connect(audio.destination);
      tone.onended = () => {
        if (audio !== active.current) return;
        active.current = null;
        void audio.close();
        setPlaying(false);
        setMessage(
          "들리지 않으면 기기의 출력 장치와 음량을 확인하고 다시 재생해 주세요.",
        );
      };
      tone.start();
      tone.stop(now + 0.85);
    } catch {
      if (active.current) void active.current.close();
      active.current = null;
      setPlaying(false);
      setMessage(
        "시험음을 재생할 수 없어요. 브라우저의 소리 설정을 확인해 주세요.",
      );
    }
  }
  return (
    <div className="col">
      <button className="btn" type="button" disabled={playing} onClick={test}>
        {playing ? "재생 중…" : "기본 스피커 시험음 재생"}
      </button>
      {message && (
        <p className="mut sm" role="status">
          {message}
        </p>
      )}
    </div>
  );
}
