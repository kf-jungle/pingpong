import { people, useDemo } from "../../app/store";
import { FriendsRegion, PartyRegion } from "../../shared/layouts";
export function BlockConfirmScreen() {
  const selected = useDemo((s) => s.selected);
  const [name] = people[selected];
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
        <PartyRegion />
        <FriendsRegion />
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
          aria-label="차단"
        >
          <header className="dlg-h">
            <h2 className="grow">차단</h2>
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
                {name}님을 차단하면 개인 메시지와 초대를 주고받을 수 없어요.
              </p>
              <p className="sy-feedback" role="alert" />
            </div>
          </div>
          <footer className="dlg-f">
            <button type="button" className="btn qui" data-dismiss="">
              취소
            </button>
            <button type="button" className="btn pri" data-confirm="">
              차단
            </button>
          </footer>
        </section>
      </div>
    </>
  );
}
