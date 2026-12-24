import { AgentLayout2 } from "../../shared/layouts";
export function RecQueryScreen() {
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
      <div className="pa-screen scrim">
        <section
          className="dlg t-r pa-sheet"
          role="dialog"
          aria-modal="true"
          aria-label="기록에 질문하기"
        >
          <header className="dlg-h">
            <h2 className="grow">기록에 질문하기</h2>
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
                이 방에서 동의한 이후의 대화만 조회해요.
                <input
                  name="query"
                  className="rev-input"
                  maxLength={72.0}
                  defaultValue="아까 누가 뭐라고 했어?"
                />
              </label>
              <div className="pp-answer" role="status">
                19:48 · 도윤 에란겔이네, 어디로 내릴까?
              </div>
              <p className="sy-feedback" role="alert" />
            </div>
          </div>
          <footer className="dlg-f">
            <button type="button" className="btn qui" data-dismiss="">
              취소
            </button>
            <button type="button" className="btn pri" data-confirm="">
              질문하기
            </button>
          </footer>
        </section>
      </div>
    </>
  );
}
