import { AgentLayout2, GlossaryDrawer } from "../../shared/layouts";
export function TermRecommendScreen() {
  return (
    <>
      <AgentLayout2 />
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
      <div className="sy-layer" inert>
        <GlossaryDrawer />
      </div>
      <div className="pa-screen scrim">
        <section
          className="dlg t-r pa-sheet"
          role="dialog"
          aria-modal="true"
          aria-label="추천 용어 확인"
        >
          <header className="dlg-h">
            <h2 className="grow">추천 용어 확인</h2>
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
              <label>
                한국어 용어
                <input
                  name="term"
                  className="rev-input"
                  maxLength={72.0}
                  defaultValue="딸피"
                />
              </label>
              <label>
                뜻
                <input
                  name="meaning"
                  className="rev-input"
                  maxLength={72.0}
                  defaultValue="체력이 거의 남지 않은 상태"
                />
              </label>
              <p className="pp-note">이 방의 용어집에만 추가해요.</p>
              <p className="sy-feedback" role="alert" />
            </div>
          </div>
          <footer className="dlg-f">
            <button type="button" className="btn qui" data-dismiss="">
              취소
            </button>
            <button type="button" className="btn pri" data-confirm="">
              용어 추가
            </button>
          </footer>
        </section>
      </div>
    </>
  );
}
