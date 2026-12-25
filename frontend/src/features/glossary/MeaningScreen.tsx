import { GlossaryLayout2 } from "../../shared/layouts";
export function MeaningScreen() {
  return (
    <>
      <GlossaryLayout2 />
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
          aria-label="Alex의 화면 · 통역 확인 요청"
        >
          <header className="dlg-h">
            <h2 className="grow">Alex의 화면 · 통역 확인 요청</h2>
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
            <div className="pa-meaning">
              <small>화자가 한 말</small>
              <p>두 명 따라온다, 서쪽이야</p>
              <small>상대에게 전달된 뜻</small>
              <div className="pa-trans">
                <span>한국어</span>
                <div>
                  <b>두 명 따라온다, 서쪽이야</b>
                </div>
              </div>
              <p className="pa-notice">
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#g4efcf3a38c" />
                </svg>
                도윤님이 통역 확인을 요청했어요.
              </p>
            </div>
          </div>
          <footer className="dlg-f">
            <button type="button" className="btn qui" data-dismiss="">
              취소
            </button>
            <button type="button" className="btn pri" data-confirm="">
              뜻 바로잡기
            </button>
          </footer>
        </section>
      </div>
    </>
  );
}
