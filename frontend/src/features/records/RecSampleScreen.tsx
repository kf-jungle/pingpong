import { ConsentList } from "./ConsentList";
import { useDemo } from "../../app/store";
import { AgentLayout2 } from "../../shared/layouts";
export function RecSampleScreen() {
  const roomName = useDemo(
    (s) => s.rooms.find((r) => r.id === s.current)?.name ?? "로비",
  );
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
          aria-label="대화 기록"
        >
          <header className="dlg-h">
            <h2 className="grow">대화 기록</h2>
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
            <div className="pp-stack">
              <div className="pp-row">
                <div>
                  <b>{roomName}</b>
                  <p className="pp-note">
                    모두 동의했어요. 지금부터 대화 텍스트만 기록해요.
                  </p>
                </div>
                <b className="pp-phase-label">기록 중</b>
              </div>
              <p className="pp-note">
                원음은 저장하지 않아요. 동의를 거절해도 통화는 계속할 수 있어요.
                동의 철회, 기록 중지 또는 퇴장 시 임시 기록을 지워요.
              </p>
              <ConsentList />
              <div className="pp-history">
                <b>동의 이후의 대화 · 1건</b>
                <p>
                  <small>19:48 · 도윤</small>
                  {" 에란겔이네, 어디로 내릴까?"}
                </p>
              </div>
              <div className="pp-row">
                <button type="button" className="btn" data-pp="sample">
                  예시 발화 추가
                </button>
                <button type="button" className="btn pri" data-pp="query">
                  AI에게 질문
                </button>
              </div>
              <div className="pp-row">
                <button type="button" className="btn qui" data-pp="later">
                  중간 참여 예시
                </button>
                <button type="button" className="btn qui dg" data-pp="erase">
                  기록 삭제
                </button>
              </div>
            </div>
          </div>
          <footer className="dlg-f">
            <button type="button" className="btn qui" data-dismiss="">
              닫기
            </button>
            <button type="button" className="btn pri" data-confirm="">
              기록 중지
            </button>
          </footer>
        </section>
      </div>
    </>
  );
}
