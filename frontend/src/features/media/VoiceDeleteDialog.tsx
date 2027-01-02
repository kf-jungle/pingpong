import { useDisplay } from "../../shared/display/language";
import { X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useSample, forgetSample, useVoiceOwner } from "../voice/sample";
import { deleteSample } from "../voice/voiceApi";
export function VoiceDeleteDialog({
  close,
  removed,
}: {
  close?: () => void;
  removed: (message?: string) => void;
}) {
  const { t: tr } = useDisplay();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const id = useSample();
  const owner = useVoiceOwner();
  const title = owner
    ? "계정에서 목소리를 삭제할까요?"
    : "올린 샘플을 삭제할까요?";
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  async function remove() {
    if (busy || !id) return;
    setBusy(true);
    let outcome;
    try {
      outcome = await deleteSample(id);
    } catch {
      setError("삭제를 확인할 수 없어요. 다시 시도해 주세요.");
      setBusy(false);
      return;
    }
    forgetSample(id, outcome);
    if (mounted.current)
      removed(
        outcome === "not_found"
          ? "이 세션에서 샘플을 찾을 수 없어 삭제 여부를 확인하지 못했어요."
          : undefined,
      );
  }
  return (
    <div
      className="pa-screen scrim"
      onClick={(event) => {
        if (event.currentTarget === event.target) close?.();
      }}
    >
      <section
        className="dlg t-r pa-sheet"
        role="dialog"
        aria-modal="true"
        aria-label={tr(title)}
      >
        <header className="dlg-h">
          <h2 className="grow">{tr(title)}</h2>
          <button
            type="button"
            className="ib"
            aria-label={tr("닫기")}
            onClick={close}
            data-dismiss=""
          >
            <X className="ic" aria-hidden="true" />
          </button>
        </header>
        <div className="dlg-b">
          <div className="pa-fields">
            <p className="pp-note">
              {busy
                ? tr("창을 닫아도 삭제 요청은 계속돼요.")
                : id
                  ? owner
                    ? tr(
                        "저장한 목소리 특징을 삭제하고 모든 방에서 복제를 중단해요. 다시 쓰려면 새로 등록해 주세요.",
                      )
                    : tr("올린 녹음을 삭제해요. 다시 녹음할 수 있어요.")
                  : tr("이 탭에 삭제할 임시 샘플이 없어요.")}
            </p>
            <p className="sy-feedback" role="alert">
              {tr(error)}
            </p>
          </div>
        </div>
        <footer className="dlg-f">
          <button
            type="button"
            className="btn qui"
            onClick={close}
            data-dismiss=""
          >
            {busy ? tr("닫기") : tr("취소")}
          </button>
          <button
            type="button"
            className="btn pri"
            onClick={remove}
            disabled={busy || !id}
          >
            {busy ? tr("삭제 중…") : tr("삭제하기")}
          </button>
        </footer>
      </section>
    </div>
  );
}
