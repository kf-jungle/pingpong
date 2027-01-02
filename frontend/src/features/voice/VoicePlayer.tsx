import { useDisplay } from "../../shared/display/language";
import { useEffect, useRef, useState } from "react";
import { Pause, Play, Volume2, VolumeX } from "lucide-react";

function time(seconds: number) {
  return "0:" + String(Math.floor(seconds)).padStart(2, "0");
}

export function VoicePlayer({ url, peaks }: { url: string; peaks: number[] }) {
  const { t } = useDisplay();
  const player = useRef<HTMLAudioElement>(null);
  const [duration, setDuration] = useState(0);
  const [position, setPosition] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const audio = player.current;
    return () => audio?.pause();
  }, []);

  function toggle() {
    const audio = player.current;
    if (!audio) return;
    if (!audio.paused) return audio.pause();
    setFailed(false);
    void audio.play().catch((error) => {
      if (error.name !== "AbortError") setFailed(true);
    });
  }

  return (
    <div>
      <audio
        ref={player}
        src={url}
        preload="auto"
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onTimeUpdate={(e) => setPosition(e.currentTarget.currentTime)}
        onVolumeChange={({ currentTarget }) => {
          setMuted(currentTarget.muted);
          setVolume(currentTarget.volume);
        }}
        onError={() => setFailed(true)}
      />
      <div
        className="voice-player"
        role="group"
        aria-label={t("복제 목소리 미리 듣기")}
      >
        <button
          type="button"
          className="voice-play"
          onClick={toggle}
          aria-label={playing ? t("일시 정지") : t("복제음 재생")}
        >
          {playing ? (
            <Pause fill="currentColor" size={18} />
          ) : (
            <Play fill="currentColor" size={18} />
          )}
        </button>
        <div className="voice-seek">
          <div aria-hidden="true">
            {peaks.map((height, i) => (
              <span
                key={i}
                style={{ height }}
                data-played={i * duration < position * peaks.length}
              />
            ))}
          </div>
          <input
            type="range"
            aria-label={t("재생 위치")}
            min={0}
            max={duration}
            step="0.01"
            disabled={!duration}
            value={position}
            aria-valuetext={time(position) + " / " + time(duration)}
            onChange={(e) => {
              const value = e.currentTarget.valueAsNumber;
              if (player.current) player.current.currentTime = value;
              setPosition(value);
            }}
          />
        </div>
        <span className="voice-time">
          {time(position)} / {time(duration)}
        </span>
        <button
          type="button"
          className="voice-mute"
          aria-label={
            muted || !volume ? t("음소거 해제") : t("미리 듣기 음소거")
          }
          onClick={() => {
            const audio = player.current;
            if (!audio) return;
            if (audio.volume === 0) {
              audio.volume = 1;
              audio.muted = false;
            } else audio.muted = !audio.muted;
          }}
        >
          {muted || !volume ? <VolumeX size={20} /> : <Volume2 size={20} />}
        </button>
        <input
          className="voice-volume"
          type="range"
          aria-label={t("미리 듣기 음량")}
          min="0"
          max="100"
          value={muted ? 0 : Math.round(volume * 100)}
          onChange={(event) => {
            if (!player.current) return;
            player.current.muted = false;
            player.current.volume = event.currentTarget.valueAsNumber / 100;
          }}
        />
      </div>
      {failed && (
        <p role="alert">{t("재생할 수 없어요. 다시 재생해 주세요.")}</p>
      )}
    </div>
  );
}
