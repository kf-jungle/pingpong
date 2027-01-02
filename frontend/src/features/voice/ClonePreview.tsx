import { useDisplay } from "../../shared/display/language";
import { useEffect, useState } from "react";
import { AudioLines, LoaderCircle, RefreshCw } from "lucide-react";
import { VoicePlayer } from "./VoicePlayer";
import { ApiError } from "../../shared/api/client";
import { previewSample } from "./voiceApi";
import { useReadySample, useVoiceOwner, restoreAccountVoice } from "./sample";

// previewSample이 확인한 24kHz 모노 PCM16의 실제 진폭을 표시한다.
function waveform(buffer: ArrayBuffer) {
  const pcm = new DataView(buffer, 44);
  const count = Math.min(88, pcm.byteLength / 2);
  const peaks = Array<number>(count).fill(0);
  for (let i = 0; i < pcm.byteLength; i += 2) {
    const bar = Math.floor((i * count) / pcm.byteLength);
    peaks[bar] = Math.max(peaks[bar], Math.abs(pcm.getInt16(i, true)));
  }
  const max = Math.max(...peaks, 1);
  return peaks.map((peak) => 3 + 31 * Math.sqrt(peak / max));
}

export function ClonePreview({
  id,
  auto,
  onReady,
}: {
  id: string;
  auto: boolean;
  onReady: (id: string) => void;
}) {
  const { t } = useDisplay();
  const owner = useVoiceOwner();
  const ready = useReadySample() === id;
  const [attempt, setAttempt] = useState(auto ? 1 : 0);
  const [error, setError] = useState("");
  const [blocked, setBlocked] = useState(false);
  const [clip, setClip] = useState<{ url: string; peaks: number[] }>();
  useEffect(() => {
    if (!attempt) return;
    const controller = new AbortController();
    let src = "";
    // 개발 모드의 첫 마운트가 취소되면 합성 횟수를 소모하지 않는다.
    const timer = window.setTimeout(async () => {
      try {
        const audio = await previewSample(id, controller.signal);
        const peaks = waveform(await audio.arrayBuffer());
        if (controller.signal.aborted) return;
        src = URL.createObjectURL(audio);
        setClip({ url: src, peaks });
        onReady(id);
      } catch (e) {
        if (controller.signal.aborted) return;
        const code = e instanceof ApiError ? e.code : "";
        if (
          owner &&
          !useReadySample.getState() &&
          code !== "TOO_MANY_REQUESTS"
        ) {
          // 회원의 첫 합성에 실패한 경우 원본은 이미 삭제되므로 같은 파일로 재시도할 수 없다.
          setBlocked(true);
          setError(
            "등록 완료를 확인하지 못했어요. 목소리를 삭제한 뒤 다시 녹음해 주세요.",
          );
          void restoreAccountVoice(owner).catch(() => {
            // 연결이 돌아오면 설정에서 다시 확인한다.
          });
          return;
        }
        setBlocked(code === "VOICE_SAMPLE_INVALID");
        setError(
          code === "VOICE_SAMPLE_INVALID"
            ? "녹음을 확인할 수 없어요. 샘플을 삭제하고 다시 녹음해 주세요."
            : code === "TOO_MANY_REQUESTS"
              ? "잠시 후 다시 시도해 주세요. 다섯 번 연속 실패한 경우에는 삭제 후 다시 등록해 주세요."
              : "지금은 복제음을 만들 수 없어요. 기본 목소리로 계속하거나 다시 시도해 주세요.",
        );
      }
    }, 0);
    return () => {
      clearTimeout(timer);
      controller.abort();
      if (src) URL.revokeObjectURL(src);
    };
  }, [attempt, id, onReady, owner]);
  if (clip) return <VoicePlayer {...clip} />;
  if (attempt && !error)
    return (
      <div className="voice-wait" role="status">
        <LoaderCircle size={21} aria-hidden="true" />
        {t("녹음을 확인하고 복제음을 만들고 있어요…")}
      </div>
    );
  return (
    <div className="voice-preview-action">
      {error && <p role="alert">{t(error)}</p>}
      {!blocked && (
        <button
          type="button"
          className="btn"
          onClick={() => {
            setError("");
            setAttempt((n) => n + 1);
          }}
        >
          {error ? (
            <RefreshCw size={18} aria-hidden="true" />
          ) : (
            <AudioLines size={20} aria-hidden="true" />
          )}
          {error
            ? t("복제 다시 시도")
            : ready
              ? t("복제음 다시 듣기")
              : t("복제에 동의하고 미리 듣기")}
        </button>
      )}
    </div>
  );
}
