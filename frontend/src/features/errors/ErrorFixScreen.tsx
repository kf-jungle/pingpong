import { CallLayout } from "../../shared/layouts";
export function ErrorFixScreen() {
  return (
    <>
      <CallLayout />
      <div className="scrim dv-mid">
        <section
          className="dlg t-r"
          role="dialog"
          aria-label="어떤 뜻으로 말했나요?"
        >
          <header className="dlg-h">
            <div className="grow">
              <h2>어떤 뜻으로 말했나요?</h2>
            </div>
            <button
              className="ib"
              type="button"
              aria-label="닫기"
              data-return=""
              data-go="party-call"
            >
              <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                <use href="/artwork.svg#ga233ce88ca" />
              </svg>
            </button>
          </header>
          <div className="dlg-b">
            <div className="pa-fields pa-truth">
              <p className="mut">쟤 개피야.</p>
              <label className="pa-check">
                <input
                  type="radio"
                  name="intent"
                  defaultValue="0"
                  defaultChecked
                />
                체력이 거의 없다
              </label>
              <label className="pa-check">
                <input type="radio" name="intent" defaultValue="1" />
                이미 죽었다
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
              <p className="sy-feedback" role="alert">
                교정에 실패했어요. 선택한 뜻으로 다시 시도해 주세요.
              </p>
            </div>
          </div>
          <footer className="dlg-f">
            <button
              className="btn qui"
              type="button"
              data-return=""
              data-go="party-call"
            >
              취소
            </button>
            <button
              type="button"
              className="btn pri"
              data-ui="apply"
              data-go="party-call"
            >
              다시 시도
            </button>
          </footer>
        </section>
      </div>
    </>
  );
}
