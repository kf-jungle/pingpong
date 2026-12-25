import { useDemo } from "../../app/store";
import { ServerDialog, ServerLayout } from "../../shared/layouts";
export function InviteResetScreen() {
  const code = useDemo((s) => s.inviteCode);
  return (
    <>
      <ServerLayout />
      <div className="scrim dv-mid" inert>
        <ServerDialog />
      </div>
      <div className="pa-screen scrim">
        <section
          className="dlg t-r pa-sheet"
          role="dialog"
          aria-modal="true"
          aria-label="초대 코드를 재발급할까요?"
        >
          <header className="dlg-h">
            <h2 className="grow">초대 코드를 재발급할까요?</h2>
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
                기존 {code} 코드와 초대 링크는 더 이상 사용할 수 없어요.
              </p>
              <p className="sy-feedback" role="alert" />
            </div>
          </div>
          <footer className="dlg-f">
            <button type="button" className="btn qui" data-dismiss="">
              취소
            </button>
            <button type="button" className="btn pri" data-confirm="">
              재발급
            </button>
          </footer>
        </section>
      </div>
    </>
  );
}
