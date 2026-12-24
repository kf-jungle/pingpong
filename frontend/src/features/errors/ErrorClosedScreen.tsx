import { ErrorsLayout } from "../../shared/layouts";
export function ErrorClosedScreen() {
  return (
    <>
      <ErrorsLayout />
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
          aria-label="모집이 마감됐어요"
        >
          <header className="dlg-h">
            <h2 className="grow">모집이 마감됐어요</h2>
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
            <p className="pp-note">
              입장 직전에 모집이 끝났어요. 다른 파티를 골라 주세요.
            </p>
          </div>
          <footer className="dlg-f">
            <button type="button" className="btn qui" data-dismiss="">
              닫기
            </button>
          </footer>
        </section>
      </div>
    </>
  );
}
