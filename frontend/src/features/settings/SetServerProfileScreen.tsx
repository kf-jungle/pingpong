import type { CSSProperties } from "react";
import { Agent } from "../agent/Agent";
import { CallCorner } from "../call/Controls";
import { ChannelServerMenu, PartyAccountTools } from "../../shared/layouts";
export function SetServerProfileScreen() {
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
                      className="se-i on"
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
                  <h1>서버별 프로필</h1>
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
                  <div style={{ width: "360px" }}>
                    <div className="fld">
                      <span className="lb">서버</span>
                      <div className="inp">
                        <span className="grow t">새벽 배그단</span>
                        <svg
                          className="ic"
                          viewBox="0 0 24 24"
                          aria-hidden="true"
                        >
                          <use href="/artwork.svg#ge28539fde2" />
                        </svg>
                      </div>
                    </div>
                  </div>
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "1fr 300px",
                      rowGap: "48px",
                      columnGap: "48px",
                    }}
                  >
                    <div className="col g16">
                      <div className="fld">
                        <span className="lb">이 서버에서 쓸 닉네임</span>
                        <div className="inp foc">
                          <span className="grow t">도윤(후방)</span>
                        </div>
                      </div>
                      <div className="fld">
                        <span className="lb">이 서버에서 쓸 사진</span>
                        <div className="row g16">
                          <span className="av a56">
                            <i
                              style={{ "--h": "var(--hue-0)" } as CSSProperties}
                            >
                              <svg viewBox="0 0 40 40" aria-hidden="true">
                                <use href="/artwork.svg#g41c20931cc" />
                              </svg>
                            </i>
                          </span>
                          <button className="btn" type="button">
                            <svg
                              className="ic"
                              viewBox="0 0 24 24"
                              aria-hidden="true"
                            >
                              <use href="/artwork.svg#gee9d5cc89a" />
                            </svg>
                            바꾸기
                          </button>
                          <button className="btn qui" type="button">
                            기본 사진 쓰기
                          </button>
                        </div>
                      </div>
                      <div className="set">
                        <div className="grow">
                          <p>서버 태그 표시</p>
                        </div>
                        <button
                          className="sw"
                          type="button"
                          role="switch"
                          aria-checked="true"
                          aria-label="서버 태그 표시"
                        />
                      </div>
                    </div>
                    <div>
                      <p className="lb" style={{ marginBottom: "8px" }}>
                        이렇게 보입니다
                      </p>
                      <ol className="slim">
                        <li
                          className="m"
                          style={{
                            paddingTop: "0px",
                            paddingRight: "0px",
                            paddingBottom: "0px",
                            paddingLeft: "0px",
                            gridTemplateColumns: "var(--avatar-md) 1fr",
                          }}
                        >
                          <span className="av a40">
                            <i
                              style={{ "--h": "var(--hue-0)" } as CSSProperties}
                            >
                              <svg viewBox="0 0 40 40" aria-hidden="true">
                                <use href="/artwork.svg#g41c20931cc" />
                              </svg>
                            </i>
                          </span>
                          <div className="m-b">
                            <p className="m-h">
                              <b>도윤(후방)</b>
                              <span
                                className="xs row"
                                style={{
                                  rowGap: "4px",
                                  columnGap: "4px",
                                  color: "var(--text-muted)",
                                }}
                              >
                                <svg
                                  viewBox="0 0 40 40"
                                  width="16"
                                  height="16"
                                  aria-hidden="true"
                                >
                                  <use href="/artwork.svg#g5216a89c75" />
                                </svg>
                                새벽
                              </span>
                            </p>
                            <div className="m-t">오늘 후방은 내가 볼게</div>
                          </div>
                        </li>
                      </ol>
                    </div>
                  </div>
                </div>
                <div className="se-sv">
                  <span className="grow t">저장하지 않은 변경이 있습니다.</span>
                  <button className="btn qui" type="button">
                    되돌리기
                  </button>
                  <button className="btn pri" type="button">
                    변경 저장
                  </button>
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
