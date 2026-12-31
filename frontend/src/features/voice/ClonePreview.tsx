import { useEffect, useRef, useState } from "react";
import { ApiError } from "../../shared/api/client";
import { previewSample } from "./voiceApi";
import { useReadySample } from "./sample";

export function ClonePreview({
  id,
  auto,
  onReady,
}: {
  id: string;
  auto: boolean;
  onReady: (id: string) => void;
}) {
  const ready = useReadySample() === id;
  const [attempt, setAttempt] = useState(auto ? 1 : 0);
  const [error, setError] = useState("");
  const [blocked, setBlocked] = useState(false);
  const [url, setUrl] = useState("");
  const player = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    if (!attempt) return;
    const controller = new AbortController();
    let src = "";
    // 개발 모드의 첫 마운트가 취소되면 합성 횟수를 소모하지 않는다.
    const timer = window.setTimeout(async () => {
      try {
        const audio = await previewSample(id, controller.signal);
        if (controller.signal.aborted) return;
        src = URL.createObjectURL(audio);
        setUrl(src);
        onReady(id);
      } catch (e) {
        if (controller.signal.aborted) return;
        const code = e instanceof ApiError ? e.code : "";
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
  }, [attempt, id, onReady]);
  useEffect(() => {
    const audio = player.current;
    return () => audio?.pause();
  }, [url]);
  if (url)
    return (
      <div>
        <p role="status">복제음 준비 완료 · 미리 듣기</p>
        <audio
          controls
          ref={player}
          src={url}
          aria-label="복제 목소리 미리 듣기"
        />
      </div>
    );
  if (attempt && !error)
    return <p role="status">녹음을 확인하고 복제음을 만들고 있어요…</p>;
  return (
    <div>
      {error && <p role="status">{error}</p>}
      {!blocked && (
        <button
          type="button"
          className="btn"
          onClick={() => {
            setError("");
            setAttempt((n) => n + 1);
          }}
        >
          {error
            ? "복제 다시 시도"
            : ready
              ? "복제음 다시 듣기"
              : "복제에 동의하고 미리 듣기"}
        </button>
      )}
    </div>
  );
}
