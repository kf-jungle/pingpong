import { Agent } from "../agent/Agent";
import { CallCorner } from "../call/Controls";
import { ChannelServerMenu, PartyAccountTools } from "../../shared/layouts";
export function SetFilterScreen() {
  return (
    <>
      <div
        className="gd"
        style={{
          gridTemplateColumns: "272px minmax(0px, 1fr)",
          gridTemplateRows: "minmax(0px, 1fr)",
          gridTemplateAreas: '"s m"',
        }}
      >
        <section
          className="rg t-n vt"
          data-k="st.hub"
          data-r="설정 목록"
          style={{
            gridRowStart: "s",
            gridColumnStart: "s",
            gridRowEnd: "s",
            gridColumnEnd: "s",
          }}
        >
          <div className="in">
            <aside className="sy-side">
              <div className="sy-server">
                <button
                  type="button"
                  data-ui="servers"
                  aria-expanded="false"
                  aria-label="서버 전환, 배틀그라운드"
                >
                  <img className="sy-mark" src="/pingpong.svg" alt="PingPong" />
                  <b className="t">배틀그라운드</b>
                  <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                    <use href="/artwork.svg#ge28539fde2" />
                  </svg>
                </button>
                <button
                  type="button"
                  className="sy-icon"
                  data-ui="fold"
                  aria-label="사이드바 접기"
                  title="사이드바 접기"
                >
                  <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                    <use href="/artwork.svg#g6d1ee012bc" />
                  </svg>
                </button>
              </div>
              <ChannelServerMenu />
              <div className="sy-tree sy-settings-nav">
                <div className="se se-side">
                  <nav aria-label="설정">
                    <button type="button" className="hsr">
                      <svg
                        className="ic"
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                      >
                        <use href="/artwork.svg#g9209ec9a2a" />
                      </svg>
                      <span>설정 찾기</span>
                    </button>
                    <p className="gh">내 계정</p>
                    <button
                      type="button"
                      className="se-i"
                      data-go="set-profile"
                    >
                      <span>프로필</span>
                    </button>
                    <button
                      type="button"
                      className="se-i"
                      data-go="set-server-profile"
                    >
                      <span>서버별 프로필</span>
                    </button>
                    <button
                      type="button"
                      className="se-i"
                      data-go="set-account"
                    >
                      <span>계정과 로그인</span>
                    </button>
                    <button
                      type="button"
                      className="se-i"
                      data-go="set-privacy"
                    >
                      <span>개인정보와 차단</span>
                    </button>
                    <p className="gh">음성과 통역</p>
                    <button type="button" className="se-i" data-go="set-voice">
                      <span>마이크와 스피커</span>
                    </button>
                    <button
                      type="button"
                      className="se-i"
                      data-go="set-translate"
                    >
                      <span>통역 언어와 자막</span>
                    </button>
                    <button
                      type="button"
                      className="se-i on"
                      data-go="set-filter"
                    >
                      <span>번역 표현</span>
                    </button>
                    <button
                      type="button"
                      className="se-i"
                      data-go="set-myvoice"
                    >
                      <span>내 목소리</span>
                    </button>
                    <button type="button" className="se-i" data-go="set-agent">
                      <span>AI 에이전트</span>
                    </button>
                    <button type="button" className="se-i" data-go="set-camera">
                      <span>카메라</span>
                    </button>
                    <p className="gh">앱</p>
                    <button type="button" className="se-i" data-go="set-notify">
                      <span>알림</span>
                    </button>
                    <button
                      type="button"
                      className="se-i"
                      data-go="set-display"
                    >
                      <span>화면</span>
                    </button>
                    <button type="button" className="se-i" data-go="set-keys">
                      <span>단축키</span>
                    </button>
                  </nav>
                </div>
              </div>
              <CallCorner />
            </aside>
          </div>
        </section>
        <section
          className="rg t-m sqr"
          data-k="pg.main"
          data-r="본문"
          style={{
            gridRowStart: "m",
            gridColumnStart: "m",
            gridRowEnd: "m",
            gridColumnEnd: "m",
          }}
        >
          <div className="in">
            <div className="se se-one">
              <div className="se-m">
                <header className="se-h sy-page-head">
                  <button
                    type="button"
                    className="sy-icon sy-open"
                    data-ui="fold"
                    aria-label="사이드바 열기"
                    title="사이드바 열기"
                  >
                    <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                      <use href="/artwork.svg#g380a0dac06" />
                    </svg>
                  </button>
                  <h1>번역 표현</h1>
                  <span className="grow" />
                  <span className="esc">
                    <button
                      className="ib"
                      type="button"
                      aria-label="설정 닫기"
                      data-return=""
                      data-go="channel-text"
                    >
                      <svg
                        className="ic"
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                      >
                        <use href="/artwork.svg#ga233ce88ca" />
                      </svg>
                    </button>
                    <span aria-hidden="true">ESC</span>
                  </span>
                  <PartyAccountTools />
                </header>
                <div className="se-b">
                  <p className="mut">
                    나에게 들리는 번역 음성과 자막에만 적용됩니다. 원음은 바뀌지
                    않습니다.
                  </p>
                  <div
                    role="radiogroup"
                    className="col"
                    style={{ rowGap: "8px", columnGap: "8px" }}
                  >
                    <button
                      className="opt"
                      type="button"
                      role="radio"
                      aria-checked="false"
                      style={{ minHeight: "72px" }}
                    >
                      <span className="ck rd">
                        <svg
                          className="ic"
                          viewBox="0 0 24 24"
                          aria-hidden="true"
                        >
                          <use href="/artwork.svg#g614b95e7d4" />
                        </svg>
                      </span>
                      <span style={{ width: "160px" }} className="str">
                        그대로 듣기
                      </span>
                      <span className="grow">
                        네 뒤에 두 명 있어, 이 멍청아! 들어가지 마!
                      </span>
                      <span
                        className="ib"
                        role="img"
                        aria-label="그대로 듣기 들어 보기"
                      >
                        <svg
                          className="ic"
                          viewBox="0 0 24 24"
                          aria-hidden="true"
                        >
                          <use href="/artwork.svg#g67a5438663" />
                        </svg>
                      </span>
                    </button>
                    <button
                      className="opt"
                      type="button"
                      role="radio"
                      aria-checked="false"
                      style={{ minHeight: "72px" }}
                    >
                      <span className="ck rd">
                        <svg
                          className="ic"
                          viewBox="0 0 24 24"
                          aria-hidden="true"
                        >
                          <use href="/artwork.svg#g614b95e7d4" />
                        </svg>
                      </span>
                      <span style={{ width: "160px" }} className="str">
                        욕설만 삐 소리로
                      </span>
                      <span className="grow">
                        네 뒤에 두 명 있어, 이 삐―! 들어가지 마!
                      </span>
                      <span
                        className="ib"
                        role="img"
                        aria-label="욕설만 삐 소리로 들어 보기"
                      >
                        <svg
                          className="ic"
                          viewBox="0 0 24 24"
                          aria-hidden="true"
                        >
                          <use href="/artwork.svg#g67a5438663" />
                        </svg>
                      </span>
                    </button>
                    <button
                      className="opt"
                      type="button"
                      role="radio"
                      aria-checked="false"
                      style={{ minHeight: "72px" }}
                    >
                      <span className="ck rd">
                        <svg
                          className="ic"
                          viewBox="0 0 24 24"
                          aria-hidden="true"
                        >
                          <use href="/artwork.svg#g614b95e7d4" />
                        </svg>
                      </span>
                      <span style={{ width: "160px" }} className="str">
                        부드럽게 바꾸기
                      </span>
                      <span className="grow">
                        네 뒤에 두 명 있어, 조심해! 들어가지 마!
                      </span>
                      <span
                        className="ib"
                        role="img"
                        aria-label="부드럽게 바꾸기 들어 보기"
                      >
                        <svg
                          className="ic"
                          viewBox="0 0 24 24"
                          aria-hidden="true"
                        >
                          <use href="/artwork.svg#g67a5438663" />
                        </svg>
                      </span>
                    </button>
                    <button
                      className="opt"
                      type="button"
                      role="radio"
                      aria-checked="true"
                      style={{ minHeight: "72px" }}
                    >
                      <span className="ck rd on">
                        <svg
                          className="ic"
                          viewBox="0 0 24 24"
                          aria-hidden="true"
                        >
                          <use href="/artwork.svg#g614b95e7d4" />
                        </svg>
                      </span>
                      <span style={{ width: "160px" }} className="str">
                        작전만 듣기
                      </span>
                      <span className="grow">후방 적 둘. 진입 금지.</span>
                      <span
                        className="ib"
                        role="img"
                        aria-label="작전만 듣기 들어 보기"
                      >
                        <svg
                          className="ic"
                          viewBox="0 0 24 24"
                          aria-hidden="true"
                        >
                          <use href="/artwork.svg#g67a5438663" />
                        </svg>
                      </span>
                    </button>
                  </div>
                  <p className="sm mut">
                    어떤 방식을 골라도 인원, 방향, 지명, 금지 표현은 빼지
                    않습니다.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>
      <Agent />
    </>
  );
}
