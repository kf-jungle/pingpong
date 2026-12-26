import { Preview } from "./Preview";
import { useEffect, useState } from "react";
import { ApiError } from "../../shared/api/client";
import { recognizeSample, deleteSample } from "./voiceApi";
import { forgetSample, useSample } from "./sample";

const normalize = (text: string) =>
  text
    .normalize("NFC")
    .replace(/[^가-힣a-zA-Z0-9]/g, "")
    .toLowerCase();

export function Recognition({
  id,
  prompts,
  clips,
  confirm,
  redo,
}: {
  id: string;
  prompts: string[];
  clips: Float32Array[];
  confirm: () => void;
  redo: (index: number) => void;
}) {
  const [texts, setTexts] = useState<string[]>();
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [deleting, setDeleting] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void recognizeSample(id, clips, controller.signal)
        .then((values) => {
          if (!controller.signal.aborted) setTexts(values);
        })
        .catch((e) => {
          if (!controller.signal.aborted)
            setError(
              e instanceof ApiError && e.code === "VOICE_SAMPLE_INVALID"
                ? "녹음을 확인할 수 없어요. 다시 녹음해 주세요."
                : "문구 인식에 실패했어요. 다시 시도하거나 녹음을 직접 확인해 주세요.",
            );
        });
    }, 0);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [id, clips, retry]);

  async function repeat(index: number) {
    if (deleting) return;
    setDeleting(true);
    try {
      await deleteSample(id);
    } catch (e) {
      if (!(e instanceof ApiError && e.code === "NOT_FOUND")) {
        setError("이전 녹음을 삭제하지 못했어요. 다시 시도해 주세요.");
        setDeleting(false);
        return;
      }
    }
    if (useSample.getState() === id) {
      redo(index);
      forgetSample(id);
    }
  }

  return (
    <div>
      <h2 className="h2">문구 인식 확인</h2>
      {!texts && !error ? (
        <p role="status">세 문장을 인식하고 있어요…</p>
      ) : (
        <>
          <ol className="voice-lines">
            {prompts.map((prompt, i) => (
              <li key={prompt}>
                <div className="grow">
                  <p>{prompt}</p>
                  <Preview clip={clips[i]} index={i} />
                  <p className="mut sm">
                    {texts
                      ? texts[i] || "인식한 말이 없어요."
                      : "인식 결과 없음"}
                  </p>
                  {texts && normalize(texts[i]) !== normalize(prompt) && (
                    <span className="sm">
                      문구가 달라요. 녹음을 확인해 주세요.
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  className="btn"
                  disabled={deleting}
                  onClick={() => void repeat(i)}
                >
                  {i + 1}번 다시 녹음
                </button>
              </li>
            ))}
          </ol>
          {error && <p role="alert">{error}</p>}
          {!texts && (
            <button
              className="btn"
              type="button"
              disabled={deleting}
              onClick={() => {
                setError("");
                setRetry((n) => n + 1);
              }}
            >
              인식 재시도
            </button>
          )}
          <p className="mut sm">
            다시 녹음하면 올린 파일을 지우고 다른 두 문장은 기기에 남겨요.
          </p>
          <button
            className="btn pri"
            type="button"
            disabled={deleting}
            onClick={confirm}
          >
            {texts ? "확인하고 복제음 만들기" : "인식 없이 복제음 만들기"}
          </button>
        </>
      )}
    </div>
  );
}
