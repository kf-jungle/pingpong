import { useDemo } from "../../app/store";
import type { CSSProperties } from "react";
import { Agent } from "../agent/Agent";
import { CallCorner } from "../call/Controls";
import { ChannelServerMenu, PartyAccountTools } from "../../shared/layouts";
export function SetTranslateScreen() {
  const cc = useDemo((s) => s.cc);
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
                      className="se-i on"
                      data-go="set-translate"
                    >
                      <span>통역 언어와 자막</span>
                    </button>
                    <button type="button" className="se-i" data-go="set-filter">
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
                  <h1>통역 언어와 자막</h1>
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
                  <div className="pp-flex">
                    <label>
                      내가 말할 언어
                      <select
                        className="rev-input"
                        name="say"
                        aria-label="내가 말할 언어"
                        defaultValue="KO"
                      >
                        <option value="KO">한국어</option>
                        <option value="EN">영어</option>
                        <option value="JA">일본어</option>
                        <option value="ZH">중국어</option>
                      </select>
                    </label>
                    <label>
                      통역을 들을 언어
                      <select
                        className="rev-input"
                        name="hear"
                        aria-label="통역을 들을 언어"
                        defaultValue="KO"
                      >
                        <option value="KO">한국어</option>
                        <option value="EN">영어</option>
                        <option value="JA">일본어</option>
                        <option value="ZH">중국어</option>
                      </select>
                    </label>
                  </div>
                  <p className="pp-note pp-langs" role="status">
                    수신 언어와 같은 발화는 원음으로 바로 들어요.
                  </p>
                  <div>
                    <p className="h2">자막</p>
                    <div className="set">
                      <div className="grow">
                        <p>통화 중 자막 보기</p>
                      </div>
                      <button
                        className="sw"
                        type="button"
                        role="switch"
                        aria-checked={cc}
                        aria-label="자막 보기"
                        data-pp="cc"
                      />
                    </div>
                    <div className="set">
                      <div className="grow">
                        <p>원문 보기</p>
                        <p className="mut sm">
                          대화에 마우스를 올리거나 원문 버튼을 누르면 보여요.
                        </p>
                      </div>
                      <svg
                        className="ic"
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                      >
                        <use href="/artwork.svg#gaf9882b168" />
                      </svg>
                    </div>
                    <div className="set">
                      <div className="grow">
                        <p>게임 중에는 자막 숨기기</p>
                      </div>
                      <button
                        className="sw"
                        type="button"
                        role="switch"
                        aria-checked="false"
                        aria-label="게임 중 자막 숨기기"
                      />
                    </div>
                  </div>
                  <div>
                    <p className="h2" style={{ marginBottom: "12px" }}>
                      미리 보기
                    </p>
                    <ol
                      className="subs"
                      style={{
                        borderTopWidth: "0px",
                        borderRightWidth: "0px",
                        borderBottomWidth: "0px",
                        borderLeftWidth: "0px",
                        borderTopStyle: "none",
                        borderRightStyle: "none",
                        borderBottomStyle: "none",
                        borderLeftStyle: "none",
                        borderTopColor: "currentcolor",
                        borderRightColor: "currentcolor",
                        borderBottomColor: "currentcolor",
                        borderLeftColor: "currentcolor",
                        borderImageSource: "none",
                        borderImageSlice: "100%",
                        borderImageWidth: "1",
                        borderImageOutset: "0",
                        borderImageRepeat: "stretch",
                        paddingTop: "0px",
                        paddingRight: "0px",
                        paddingBottom: "0px",
                        paddingLeft: "0px",
                      }}
                    >
                      <li className="now-c play rev-message">
                        <span className="av a24">
                          <i style={{ "--h": "var(--hue-3)" } as CSSProperties}>
                            <svg viewBox="0 0 40 40" aria-hidden="true">
                              <use href="/artwork.svg#g34ac75384b" />
                            </svg>
                          </i>
                        </span>
                        <div>
                          <span className="who">
                            <b>Alex</b>
                            <span className="lang" data-l="EN">
                              EN
                            </span>
                            <button
                              type="button"
                              className="rev-original"
                              aria-pressed="false"
                              aria-label="원문 보기"
                              title="원문 보기"
                            >
                              <svg
                                className="ic"
                                viewBox="0 0 24 24"
                                aria-hidden="true"
                              >
                                <use href="/artwork.svg#gaf9882b168" />
                              </svg>
                              <span>원문</span>
                            </button>
                          </span>
                          <span className="cx rev-main">
                            내가 왼쪽으로 돌게, 바위에서 엄호해 줘
                          </span>
                          <span className="ox rev-source">
                            <span lang="en">
                              I'll flank left, cover me from the rock
                            </span>
                          </span>
                        </div>
                      </li>
                    </ol>
                  </div>
                  <div className="pp-row">
                    <div>
                      <b>통화로 돌아가기</b>
                      <p className="pp-note">선택한 언어는 바로 적용돼요.</p>
                    </div>
                    <button
                      className="btn qui"
                      type="button"
                      data-go="party-call"
                    >
                      <svg
                        className="ic"
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                      >
                        <use href="/artwork.svg#g439b60590d" />
                      </svg>
                      돌아가기
                    </button>
                  </div>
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
