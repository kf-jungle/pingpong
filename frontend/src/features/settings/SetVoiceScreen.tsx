import type { CSSProperties } from "react";
import { Agent } from "../agent/Agent";
import { CallCorner } from "../call/Controls";
import { ChannelServerMenu, PartyAccountTools } from "../../shared/layouts";
export function SetVoiceScreen() {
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
                    <button
                      type="button"
                      className="se-i on"
                      data-go="set-voice"
                    >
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
                  <h1>마이크와 스피커</h1>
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
                  <section className="pp-stack">
                    <div className="pp-row">
                      <div>
                        <b>잡음 제거</b>
                        <p className="pp-note">키보드와 주변 소음을 줄여요.</p>
                      </div>
                      <button
                        type="button"
                        className="sy-toggle"
                        data-pp="noise"
                        role="switch"
                        aria-label="잡음 제거"
                        aria-checked="true"
                      >
                        <span>잡음 제거</span>
                        <i />
                      </button>
                    </div>
                    <div className="pp-row">
                      <div>
                        <b>마이크 전송 방식</b>
                        <p className="pp-note">
                          눌러서 말하기는 V 키를 사용해요.
                        </p>
                      </div>
                      <select
                        className="rev-input"
                        name="transmit"
                        aria-label="transmit"
                        defaultValue="auto"
                      >
                        <option value="auto">음성 감지</option>
                        <option value="press">눌러서 말하기</option>
                      </select>
                    </div>
                    <button
                      type="button"
                      className="sy-item"
                      data-go="set-camera"
                    >
                      <svg
                        className="ic"
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                      >
                        <use href="/artwork.svg#g33bb1d2d5a" />
                      </svg>
                      카메라 설정
                    </button>
                  </section>
                  <div
                    className="two"
                    style={{ rowGap: "40px", columnGap: "40px" }}
                  >
                    <div className="col g16">
                      <div className="fld">
                        <span className="lb">마이크</span>
                        <div className="inp">
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
                            <use href="/artwork.svg#g6a881dcd08" />
                          </svg>
                          <span className="grow t">Yeti Nano</span>
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
                            <use href="/artwork.svg#ge28539fde2" />
                          </svg>
                        </div>
                      </div>
                      <div className="fld">
                        <span className="lb">마이크 음량</span>
                        <div className="row">
                          <span
                            className="sl"
                            role="slider"
                            aria-label="마이크 음량"
                            aria-valuenow={80.0}
                            aria-valuemin={0.0}
                            aria-valuemax={100.0}
                            tabIndex={0.0}
                            style={{ "--v": "80%" } as CSSProperties}
                          />
                          <span className="num sm">80</span>
                        </div>
                      </div>
                    </div>
                    <div className="col g16">
                      <div className="fld">
                        <span className="lb">스피커 또는 헤드셋</span>
                        <div className="inp">
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
                            <use href="/artwork.svg#g439b60590d" />
                          </svg>
                          <span className="grow t">Arctis 7</span>
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
                            <use href="/artwork.svg#ge28539fde2" />
                          </svg>
                        </div>
                      </div>
                      <div className="fld">
                        <span className="lb">전체 출력 음량</span>
                        <div className="row">
                          <span
                            className="sl"
                            role="slider"
                            aria-label="출력 음량"
                            aria-valuenow={65.0}
                            aria-valuemin={0.0}
                            aria-valuemax={100.0}
                            tabIndex={0.0}
                            style={{ "--v": "65%" } as CSSProperties}
                          />
                          <span className="num sm">65</span>
                        </div>
                      </div>
                    </div>
                  </div>
                  <div className="fld">
                    <div className="row">
                      <span className="lb grow">입력 감도</span>
                      <span className="sm mut">
                        선보다 큰 소리만 전송합니다.
                      </span>
                    </div>
                    <div style={{ position: "relative" }}>
                      <div
                        className="meter"
                        role="meter"
                        aria-label="입력 크기"
                        aria-valuenow={14.0}
                        aria-valuemin={0.0}
                        aria-valuemax={24.0}
                      >
                        <i className="f" />
                        <i className="f" />
                        <i className="f" />
                        <i className="f" />
                        <i className="f" />
                        <i className="f" />
                        <i className="f" />
                        <i className="f" />
                        <i className="f" />
                        <i className="f" />
                        <i className="f" />
                        <i className="f" />
                        <i className="f" />
                        <i className="f" />
                        <i className="" />
                        <i className="" />
                        <i className="" />
                        <i className="" />
                        <i className="" />
                        <i className="" />
                        <i className="" />
                        <i className="" />
                        <i className="" />
                        <i className="" />
                      </div>
                      <span
                        style={{
                          position: "absolute",
                          left: "34%",
                          top: "-4px",
                          width: "2px",
                          height: "20px",
                        }}
                      />
                    </div>
                    <div className="row">
                      <span
                        className="sl"
                        role="slider"
                        aria-label="입력 감도"
                        aria-valuenow={34.0}
                        aria-valuemin={0.0}
                        aria-valuemax={100.0}
                        tabIndex={0.0}
                        style={{ "--v": "34%" } as CSSProperties}
                      />
                      <span className="num sm">-42dB</span>
                    </div>
                  </div>
                  <div className="row">
                    <button className="btn" type="button">
                      <svg
                        className="ic"
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                      >
                        <use href="/artwork.svg#g67a5438663" />
                      </svg>
                      내 소리 들어 보기
                    </button>
                    <button className="btn" type="button">
                      <svg
                        className="ic"
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                      >
                        <use href="/artwork.svg#g4b74248cab" />
                      </svg>
                      시험 음성 재생
                    </button>
                  </div>
                  <div>
                    <div className="set">
                      <div className="grow">
                        <p>이 기기의 설정 기억</p>
                        <p className="mut sm">
                          다음에 접속할 때 장치, 감도, 음량을 그대로 불러옵니다.
                        </p>
                      </div>
                      <button
                        className="sw"
                        type="button"
                        role="switch"
                        aria-checked="true"
                        aria-label="장치 설정 기억"
                      />
                    </div>
                  </div>
                  <p className="row sm">
                    <svg
                      className="ic s"
                      viewBox="0 0 24 24"
                      aria-hidden="true"
                    >
                      <use href="/artwork.svg#gfdad0b8ebc" />
                    </svg>
                    <span>
                      {"지난번에 쓰던 "}
                      <b>AirPods Pro</b>가 연결되어 있지 않아 Arctis 7로
                      바꿨습니다.
                    </span>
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
