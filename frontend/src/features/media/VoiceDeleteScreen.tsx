import { SettingsRegion, SettingsRegion3 } from "../../shared/layouts";
import { useEffect, useRef, useState } from "react";
import { useGo } from "../../app/navigation";
import { notify } from "../../app/store";
import { useSample, forgetSample } from "../voice/sample";
import { deleteSample } from "../voice/voiceApi";
export function VoiceDeleteScreen() {
  const go = useGo();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const id = useSample();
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
    if (outcome === "not_found" && mounted.current)
      notify("이 세션에서 샘플을 찾을 수 없어 삭제 여부를 확인하지 못했어요.");
    forgetSample(id, outcome);
    if (mounted.current) go("set-myvoice");
  }
  return (
    <>
      {import.meta.env.DEV && (
        <>
          <div
            className="gd"
            style={{
              gridTemplateColumns: "272px minmax(0px, 1fr)",
              gridTemplateRows: "minmax(0px, 1fr)",
              gridTemplateAreas: '"s m"',
            }}
            inert
          >
            <SettingsRegion />
            <SettingsRegion3 />
          </div>
          <div className="pp-floater t-r" inert>
            <button
              type="button"
              className="pp-launch"
              data-pp="agent"
              aria-label="PingPong AI 열기"
              title="PingPong AI · F7"
              aria-haspopup="dialog"
              aria-expanded="false"
              aria-keyshortcuts="F7"
            >
              <svg
                className="pp-robot"
                viewBox="0 0 28 28"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.9"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <use href="/artwork.svg#ga4ac249f42" />
              </svg>
            </button>
          </div>
        </>
      )}
      <div className="pa-screen scrim">
        <section
          className="dlg t-r pa-sheet"
          role="dialog"
          aria-modal="true"
          aria-label="올린 샘플을 삭제할까요?"
        >
          <header className="dlg-h">
            <h2 className="grow">올린 샘플을 삭제할까요?</h2>
            <button
              type="button"
              className="ib"
              aria-label="닫기"
              data-dismiss=""
            >
              <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                <use href="/artwork.svg#ga233ce88ca" />
              </svg>
            </button>
          </header>
          <div className="dlg-b">
            <div className="pa-fields">
              <p className="pp-note">
                {busy
                  ? "창을 닫아도 삭제 요청은 계속돼요."
                  : id
                    ? "올린 녹음을 삭제해요. 다시 녹음할 수 있어요."
                    : "이 탭에 삭제할 임시 샘플이 없어요."}
              </p>
              <p className="sy-feedback" role="alert">
                {error}
              </p>
            </div>
          </div>
          <footer className="dlg-f">
            <button type="button" className="btn qui" data-dismiss="">
              {busy ? "닫기" : "취소"}
            </button>
            <button
              type="button"
              className="btn pri"
              onClick={remove}
              disabled={busy || !id}
            >
              {busy ? "삭제 중…" : "삭제하기"}
            </button>
          </footer>
        </section>
      </div>
    </>
  );
}
