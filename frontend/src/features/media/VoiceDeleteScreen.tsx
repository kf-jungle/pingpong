import { SettingsRegion, SettingsRegion3 } from "../../shared/layouts";
import { useState } from "react";
import { useGo } from "../../app/navigation";
import { currentSample, saveSample } from "../voice/sample";
import { deleteSample } from "../voice/voiceApi";
import { ApiError } from "../../shared/api/client";
export function VoiceDeleteScreen() {
  const go = useGo();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const id = currentSample();
  async function remove() {
    if (busy || !id) return;
    setBusy(true);
    try {
      await deleteSample(id);
    } catch (e) {
      if (!(e instanceof ApiError && e.code === "NOT_FOUND")) {
        setError("삭제를 확인할 수 없어요. 다시 시도해 주세요.");
        setBusy(false);
        return;
      }
    }
    if (currentSample() === id) saveSample(null);
    go("set-myvoice");
  }
  return (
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
                올린 녹음을 삭제해요. 다시 녹음할 수 있어요.
              </p>
              <p className="sy-feedback" role="alert">
                {error}
              </p>
            </div>
          </div>
          <footer className="dlg-f">
            <button type="button" className="btn qui" data-dismiss="">
              취소
            </button>
            <button
              type="button"
              className="btn pri"
              onClick={remove}
              disabled={busy || !id}
            >
              삭제하기
            </button>
          </footer>
        </section>
      </div>
    </>
  );
}
