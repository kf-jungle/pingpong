import { AgentLayout2 } from "../../shared/layouts";
export function ScenarioScreen() {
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
          aria-label="예외 상황 체험"
        >
          <header className="dlg-h">
            <h2 className="grow">예외 상황 체험</h2>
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
                상황 선택
                <select
                  className="rev-input"
                  name="scenario"
                  aria-label="scenario"
                  defaultValue=""
                >
                  <option value="">정상 동작</option>
                  <option value="voice">녹음 실패</option>
                  <option value="quality">녹음 음질 부족</option>
                  <option value="fix">오역 교정 실패</option>
                  <option value="term">새 용어 다국어 변환 실패</option>
                  <option value="draft">AI 용어 초안 생성 실패</option>
                  <option value="closed">입장 직전 모집 마감</option>
                  <option value="friends">친구 전용 방 입장 거절</option>
                  <option value="private">초대 전용 방 입장 거절</option>
                  <option value="text">비공개 채팅 채널 접근 거절</option>
                  <option value="login">로그인 실패</option>
                  <option value="otp">이메일 인증번호 만료</option>
                  <option value="session">세션 만료</option>
                  <option value="sync">기기 간 동기화 실패</option>
                  <option value="upload">파일 업로드 실패</option>
                </select>
              </label>
              <p className="pp-note">
                선택한 화면에서 다음 동작 한 번에만 적용돼요. 이후에는
                정상적으로 다시 시도할 수 있어요.
              </p>
              <p className="sy-feedback" role="alert" />
            </div>
          </div>
          <footer className="dlg-f">
            <button type="button" className="btn qui" data-dismiss="">
              취소
            </button>
            <button type="button" className="btn pri" data-confirm="">
              화면 열기
            </button>
          </footer>
        </section>
      </div>
    </>
  );
}
