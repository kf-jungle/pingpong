import { RoomConsentSettings } from "./RoomConsentSettings";
import type { CSSProperties } from "react";
import { Agent } from "../agent/Agent";
import { CallCorner } from "../call/Controls";
import { ChannelServerMenu, PartyAccountTools } from "../../shared/layouts";
export function SetPrivacyScreen() {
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
                      className="se-i on"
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
                  <h1>개인정보와 차단</h1>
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
                  <RoomConsentSettings />
                  <div>
                    <div className="set">
                      <div className="grow">
                        <p>나에게 메시지를 보낼 수 있는 사람</p>
                      </div>
                      <div style={{ width: "232px" }}>
                        <div className="inp">
                          <span className="grow t">친구와 같은 서버 멤버</span>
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
                    <div className="set">
                      <div className="grow">
                        <p>친구 요청을 보낼 수 있는 사람</p>
                      </div>
                      <div style={{ width: "232px" }}>
                        <div className="inp">
                          <span className="grow t">친구의 친구</span>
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
                    <div className="set">
                      <div className="grow">
                        <p>민감한 이미지와 영상</p>
                        <p className="mut sm">친구가 아닌 사람이 보낸 것</p>
                      </div>
                      <div style={{ width: "232px" }}>
                        <div className="inp">
                          <span className="grow t">가리고 경고하기</span>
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
                    <div className="set">
                      <div className="grow">
                        <p>통역 품질 개선에 기록 제공</p>
                        <p className="mut sm">
                          시각과 멈춘 단계만 보내고, 대화 내용은 보내지
                          않습니다.
                        </p>
                      </div>
                      <button
                        className="sw"
                        type="button"
                        role="switch"
                        aria-checked="false"
                        aria-label="품질 기록 제공"
                      />
                    </div>
                  </div>
                  <div>
                    <p className="h2">차단한 사람 2</p>
                    <ul className="ls">
                      <li className="li">
                        <span className="av">
                          <i style={{ "--h": "var(--hue-1)" } as CSSProperties}>
                            <svg viewBox="0 0 40 40" aria-hidden="true">
                              <use href="/artwork.svg#g33b5eabba4" />
                            </svg>
                          </i>
                        </span>
                        <div className="grow">
                          <p className="t str">
                            {"Zoe "}
                            <span
                              className="mut num sm"
                              style={{ fontWeight: "400" }}
                            >
                              #9034
                            </span>
                          </p>
                        </div>
                        <button className="btn" type="button">
                          차단 해제
                        </button>
                      </li>
                      <li className="li">
                        <span className="av">
                          <i style={{ "--h": "var(--hue-0)" } as CSSProperties}>
                            <svg viewBox="0 0 40 40" aria-hidden="true">
                              <use href="/artwork.svg#g98c963fe9c" />
                            </svg>
                          </i>
                        </span>
                        <div className="grow">
                          <p className="t str">
                            <span lang="zh">林然</span>{" "}
                            <span
                              className="mut num sm"
                              style={{ fontWeight: "400" }}
                            >
                              #8046
                            </span>
                          </p>
                        </div>
                        <button className="btn" type="button">
                          차단 해제
                        </button>
                      </li>
                    </ul>
                  </div>
                  <div className="row">
                    <button className="btn" type="button">
                      <svg
                        className="ic"
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                      >
                        <use href="/artwork.svg#g7302780785" />
                      </svg>
                      내 데이터 내려받기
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
