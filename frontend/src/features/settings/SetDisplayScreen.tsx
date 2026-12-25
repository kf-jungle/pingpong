import type { CSSProperties } from "react";
import { Agent } from "../agent/Agent";
import { CallCorner } from "../call/Controls";
import { ChannelServerMenu, PartyAccountTools } from "../../shared/layouts";
export function SetDisplayScreen() {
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
                      className="se-i on"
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
                  <h1>화면</h1>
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
                  <div className="fld">
                    <span className="lb">밝기</span>
                    <div
                      className="row g16"
                      role="radiogroup"
                      aria-label="밝기"
                    >
                      <button
                        type="button"
                        role="radio"
                        aria-checked="false"
                        data-mode="dark"
                        className="col"
                        style={{
                          rowGap: "8px",
                          columnGap: "8px",
                          width: "200px",
                        }}
                      >
                        <span
                          style={{
                            display: "grid",
                            gridTemplateColumns: "24px 52px 1fr",
                            height: "112px",
                            overflowX: "hidden",
                            overflowY: "hidden",
                            boxShadow: "0 0 0 1px var(--line-strong)",
                          }}
                        >
                          <i
                            style={{
                              backgroundImage: "initial",
                              backgroundPositionX: "initial",
                              backgroundPositionY: "initial",
                              backgroundSize: "initial",
                              backgroundRepeat: "initial",
                              backgroundAttachment: "initial",
                              backgroundOrigin: "initial",
                              backgroundClip: "initial",
                              backgroundColor: "rgb(13, 16, 19)",
                            }}
                          />
                          <i
                            style={{
                              backgroundImage: "initial",
                              backgroundPositionX: "initial",
                              backgroundPositionY: "initial",
                              backgroundSize: "initial",
                              backgroundRepeat: "initial",
                              backgroundAttachment: "initial",
                              backgroundOrigin: "initial",
                              backgroundClip: "initial",
                              backgroundColor: "rgb(22, 24, 28)",
                            }}
                          />
                          <i
                            style={{
                              backgroundImage: "initial",
                              backgroundPositionX: "initial",
                              backgroundPositionY: "initial",
                              backgroundSize: "initial",
                              backgroundRepeat: "initial",
                              backgroundAttachment: "initial",
                              backgroundOrigin: "initial",
                              backgroundClip: "initial",
                              backgroundColor: "rgb(29, 31, 35)",
                            }}
                          />
                        </span>
                        <span className="row">
                          <span className="ck rd">
                            <svg
                              className="ic"
                              viewBox="0 0 24 24"
                              aria-hidden="true"
                            >
                              <use href="/artwork.svg#g614b95e7d4" />
                            </svg>
                          </span>
                          다크 모드
                        </span>
                      </button>
                      <button
                        type="button"
                        role="radio"
                        aria-checked="true"
                        data-mode="light"
                        className="col"
                        style={{
                          rowGap: "8px",
                          columnGap: "8px",
                          width: "200px",
                        }}
                      >
                        <span
                          style={{
                            display: "grid",
                            gridTemplateColumns: "24px 52px 1fr",
                            height: "112px",
                            overflowX: "hidden",
                            overflowY: "hidden",
                            boxShadow: "0 0 0 2px var(--accent-text)",
                          }}
                        >
                          <i
                            style={{
                              backgroundImage: "initial",
                              backgroundPositionX: "initial",
                              backgroundPositionY: "initial",
                              backgroundSize: "initial",
                              backgroundRepeat: "initial",
                              backgroundAttachment: "initial",
                              backgroundOrigin: "initial",
                              backgroundClip: "initial",
                              backgroundColor: "rgb(247, 248, 250)",
                            }}
                          />
                          <i
                            style={{
                              backgroundImage: "initial",
                              backgroundPositionX: "initial",
                              backgroundPositionY: "initial",
                              backgroundSize: "initial",
                              backgroundRepeat: "initial",
                              backgroundAttachment: "initial",
                              backgroundOrigin: "initial",
                              backgroundClip: "initial",
                              backgroundColor: "rgb(247, 248, 250)",
                            }}
                          />
                          <i
                            style={{
                              backgroundImage: "initial",
                              backgroundPositionX: "initial",
                              backgroundPositionY: "initial",
                              backgroundSize: "initial",
                              backgroundRepeat: "initial",
                              backgroundAttachment: "initial",
                              backgroundOrigin: "initial",
                              backgroundClip: "initial",
                              backgroundColor: "rgb(255, 255, 255)",
                            }}
                          />
                        </span>
                        <span className="row">
                          <span className="ck rd on">
                            <svg
                              className="ic"
                              viewBox="0 0 24 24"
                              aria-hidden="true"
                            >
                              <use href="/artwork.svg#g614b95e7d4" />
                            </svg>
                          </span>
                          라이트 모드
                        </span>
                      </button>
                    </div>
                  </div>
                  <div className="fld">
                    <span className="lb">글자 크기</span>
                    <div className="row" style={{ maxWidth: "520px" }}>
                      <span className="xs">가</span>
                      <span
                        className="sl"
                        role="slider"
                        aria-label="글자 크기"
                        aria-valuenow={50.0}
                        aria-valuemin={0.0}
                        aria-valuemax={100.0}
                        tabIndex={0.0}
                        style={{ "--v": "50%" } as CSSProperties}
                      />
                      <span style={{ fontSize: "var(--fs-24)" }}>가</span>
                      <span
                        className="num sm"
                        style={{ width: "44px", textAlign: "right" }}
                      >
                        16px
                      </span>
                    </div>
                  </div>
                  <ol
                    style={{
                      paddingTop: "12px",
                      paddingRight: "0px",
                      paddingBottom: "12px",
                      paddingLeft: "0px",
                      borderTopWidth: "1px",
                      borderRightWidth: "0px",
                      borderBottomWidth: "1px",
                      borderLeftWidth: "0px",
                    }}
                  >
                    <li className="rev-message">
                      <span className="av a36">
                        <i style={{ "--h": "var(--hue-1)" } as CSSProperties}>
                          <svg viewBox="0 0 40 40" aria-hidden="true">
                            <use href="/artwork.svg#g843f3160f8" />
                          </svg>
                        </i>
                      </span>
                      <div>
                        <span className="who">
                          <b>Haruto</b>
                          <span className="lang" data-l="JA">
                            JA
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
                        <time>20:44</time>
                        <p className="rev-main">
                          학교 어때? 지난번에 옥상 자리 좋았어
                        </p>
                        <span className="ox rev-source" lang="ja">
                          学校はどう？前回の屋上、良かったよ
                        </span>
                      </div>
                    </li>
                  </ol>
                  <div style={{ width: "360px" }}>
                    <div className="fld">
                      <span className="lb">화면 언어</span>
                      <div className="inp">
                        <svg
                          className="ic"
                          viewBox="0 0 24 24"
                          aria-hidden="true"
                        >
                          <use href="/artwork.svg#gb1eed66f75" />
                        </svg>
                        <span className="grow t">한국어</span>
                        <svg
                          className="ic"
                          viewBox="0 0 24 24"
                          aria-hidden="true"
                        >
                          <use href="/artwork.svg#ge28539fde2" />
                        </svg>
                      </div>
                      <span className="hint">
                        메뉴와 버튼만 바뀝니다. 말하고 듣는 통역 언어는
                        그대로입니다.
                      </span>
                    </div>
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
