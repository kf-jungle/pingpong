import { GlossaryLayout2 } from "../../shared/layouts";
export function CorrectionScreen() {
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
          aria-label="어떤 뜻으로 말했나요?"
        >
          <header className="dlg-h">
            <h2 className="grow">어떤 뜻으로 말했나요?</h2>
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
            <div className="pa-fields pa-truth">
              <p className="mut">두 명 따라온다, 서쪽이야</p>
              <label className="pa-check">
                <input
                  type="radio"
                  name="intent"
                  defaultValue="0"
                  defaultChecked
                />
                두 명 따라온다, 서쪽이야
              </label>
              <label className="pa-check">
                <input type="radio" name="intent" defaultValue="1" />
                방금 한 말을 취소한다
              </label>
              <label className="pa-check">
                <input type="radio" name="intent" defaultValue="2" />
                직접 입력하기
              </label>
              <input
                className="rev-input"
                name="custom"
                aria-label="한국어로 뜻 입력"
                maxLength={140.0}
                placeholder="어떤 뜻인지 한국어로 적어 주세요"
                defaultValue=""
                disabled
              />
              <label className="pa-check">
                <input
                  type="checkbox"
                  name="only"
                  defaultChecked
                  defaultValue="on"
                />
                이 방에서만 적용하기
              </label>
              <p className="sy-feedback" role="alert" />
            </div>
          </div>
          <footer className="dlg-f">
            <button type="button" className="btn qui" data-dismiss="">
              취소
            </button>
            <button type="button" className="btn pri" data-confirm="">
              적용하기
            </button>
          </footer>
        </section>
      </div>
    </>
  );
}
