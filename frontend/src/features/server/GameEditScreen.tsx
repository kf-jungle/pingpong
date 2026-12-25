import { useGo } from "../../app/navigation";
import { ServerRegion, ServerRegion2 } from "../../shared/layouts";
export function GameEditScreen() {
  const requested = useGo().command?.split("게임 변경")[1]?.trim();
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
        <ServerRegion />
        <ServerRegion2 />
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
          aria-label="대표 게임 변경"
        >
          <header className="dlg-h">
            <h2 className="grow">대표 게임 변경</h2>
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
                새 게임
                <select
                  className="rev-input"
                  name="newGame"
                  defaultValue={requested || "배틀그라운드"}
                >
                  <option value="배틀그라운드">배틀그라운드</option>
                  <option value="오버워치 2">오버워치 2</option>
                  <option value="발로란트">발로란트</option>
                  <option value="리그 오브 레전드">리그 오브 레전드</option>
                  <option value="로스트아크">로스트아크</option>
                  <option value="마인크래프트">마인크래프트</option>
                  <option value="미등록 게임">미등록 게임</option>
                </select>
              </label>
              <div className="pp-custom" hidden>
                <label>
                  게임 이름
                  <input
                    name="custom-game"
                    className="rev-input"
                    maxLength={72.0}
                    defaultValue=""
                  />
                </label>
                <div className="pp-drafts" />
              </div>
              <p className="pp-note">
                기존 게임의 기본 용어와 해당 게임의 AI 초안은 제외돼요. 직접
                등록한 서버와 방 용어는 그대로 유지해요.
              </p>
              <p className="sy-feedback" role="alert" />
            </div>
          </div>
          <footer className="dlg-f">
            <button type="button" className="btn qui" data-dismiss="">
              취소
            </button>
            <button type="button" className="btn pri" data-confirm="">
              변경하기
            </button>
          </footer>
        </section>
      </div>
    </>
  );
}
