import type { CSSProperties } from "react";
import { CallCorner } from "../../features/call/Controls";
import { ChannelServerMenu } from "./channel";
import { PartyAccountTools } from "./party";
export function SettingsRegion() {
  return (
    <>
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
                    <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                      <use href="/artwork.svg#g9209ec9a2a" />
                    </svg>
                    <span>설정 찾기</span>
                  </button>
                  <p className="gh">내 계정</p>
                  <button type="button" className="se-i" data-go="set-profile">
                    <span>프로필</span>
                  </button>
                  <button
                    type="button"
                    className="se-i"
                    data-go="set-server-profile"
                  >
                    <span>서버별 프로필</span>
                  </button>
                  <button type="button" className="se-i" data-go="set-account">
                    <span>계정과 로그인</span>
                  </button>
                  <button type="button" className="se-i" data-go="set-privacy">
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
                    className="se-i on"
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
                  <button type="button" className="se-i" data-go="set-display">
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
    </>
  );
}
export function SettingsRegion2() {
  return (
    <>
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
                    <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                      <use href="/artwork.svg#g9209ec9a2a" />
                    </svg>
                    <span>설정 찾기</span>
                  </button>
                  <p className="gh">내 계정</p>
                  <button type="button" className="se-i" data-go="set-profile">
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
                    className="se-i on"
                    data-go="set-account"
                  >
                    <span>계정과 로그인</span>
                  </button>
                  <button type="button" className="se-i" data-go="set-privacy">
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
                  <button type="button" className="se-i" data-go="set-myvoice">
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
                  <button type="button" className="se-i" data-go="set-display">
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
    </>
  );
}
export function SettingsRegion3() {
  return (
    <>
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
                <h1>내 목소리</h1>
                <span className="grow" />
                <span className="esc">
                  <button
                    className="ib"
                    type="button"
                    aria-label="설정 닫기"
                    data-return=""
                    data-go="channel-text"
                  >
                    <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                      <use href="/artwork.svg#ga233ce88ca" />
                    </svg>
                  </button>
                  <span aria-hidden="true">ESC</span>
                </span>
                <PartyAccountTools />
              </header>
              <div className="se-b">
                <div className="row g24">
                  <span className="av a72">
                    <i style={{ "--h": "var(--hue-0)" } as CSSProperties}>
                      <svg viewBox="0 0 40 40" aria-hidden="true">
                        <use href="/artwork.svg#g41c20931cc" />
                      </svg>
                    </i>
                  </span>
                  <div className="grow">
                    <p className="h2">등록된 목소리를 쓰고 있습니다</p>
                    <p className="mut sm">12월 20일 등록, 문장 1개</p>
                  </div>
                  <button className="btn" type="button">
                    <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                      <use href="/artwork.svg#g67a5438663" />
                    </svg>
                    들어 보기
                  </button>
                </div>
                <div>
                  <p className="h2">녹음한 문장</p>
                  <ul className="ls">
                    <li className="li">
                      <button className="ib" type="button" aria-label="재생">
                        <svg
                          className="ic"
                          viewBox="0 0 24 24"
                          aria-hidden="true"
                        >
                          <use href="/artwork.svg#g67a5438663" />
                        </svg>
                      </button>
                      <span className="grow">
                        내가 먼저 들어갈게, 엄호해 줘
                      </span>
                      <button
                        className="btn qui"
                        type="button"
                        data-go="voice-enroll"
                      >
                        다시 녹음
                      </button>
                      <button className="ib" type="button" aria-label="삭제">
                        <svg
                          className="ic"
                          viewBox="0 0 24 24"
                          aria-hidden="true"
                        >
                          <use href="/artwork.svg#gf9001af100" />
                        </svg>
                      </button>
                    </li>
                  </ul>
                </div>
                <div>
                  <div className="set">
                    <div className="grow">
                      <p>번역 음성에 내 목소리 쓰기</p>
                      <p className="mut sm">
                        끄거나 만들기에 실패하면 기본 음성으로 읽습니다.
                      </p>
                    </div>
                    <button
                      className="sw"
                      type="button"
                      role="switch"
                      aria-checked="true"
                      aria-label="내 목소리 쓰기"
                    />
                  </div>
                  <div className="set">
                    <div className="grow">
                      <p>기본 음성</p>
                    </div>
                    <div style={{ width: "220px" }}>
                      <div className="inp">
                        <span className="grow t">낮은 톤 2</span>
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
                </div>
                <div className="set far">
                  <div className="grow">
                    <p>목소리 지우기</p>
                    <p className="mut">
                      녹음과 음색 정보를 모두 지우고, 번역 음성은 기본 음성으로
                      바뀝니다. 다시 등록할 수 있습니다.
                    </p>
                  </div>
                  <button
                    className="btn qui dg"
                    type="button"
                    data-pp="delvoice"
                  >
                    <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                      <use href="/artwork.svg#gf9001af100" />
                    </svg>
                    목소리 지우기
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
export function SettingsMb() {
  return (
    <>
      <div className="mb">
        <div className="hd1">
          <span className="who">
            <b>Alex</b>
            <span className="lang" data-l="EN">
              EN
            </span>
          </span>
          <time>20:49</time>
          <button
            type="button"
            className="rev-original"
            aria-pressed="false"
            aria-label="원문 보기"
            title="원문 보기"
          >
            <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
              <use href="/artwork.svg#gaf9882b168" />
            </svg>
            <span>원문</span>
          </button>
        </div>
        <p className="rev-main">학교 쪽 동선 그려 뒀어요</p>
        <span className="ox rev-source" lang="en">
          I drew the school route
        </span>
        <span className="im">
          <svg
            className="art-s"
            viewBox="0 0 480 270"
            preserveAspectRatio="xMidYMid slice"
            aria-hidden="true"
          >
            <use href="/artwork.svg#g061a9f4d94" />
          </svg>
        </span>
        <button type="button" className="thr" data-go="thread">
          <span className="fs">
            <span className="av a24">
              <i style={{ "--h": "var(--hue-1)" } as CSSProperties}>
                <svg viewBox="0 0 40 40" aria-hidden="true">
                  <use href="/artwork.svg#g843f3160f8" />
                </svg>
              </i>
            </span>
            <span className="av a24">
              <i style={{ "--h": "var(--hue-2)" } as CSSProperties}>
                <svg viewBox="0 0 40 40" aria-hidden="true">
                  <use href="/artwork.svg#g2738321280" />
                </svg>
              </i>
            </span>
            <span className="av a24">
              <i style={{ "--h": "var(--hue-4)" } as CSSProperties}>
                <svg viewBox="0 0 40 40" aria-hidden="true">
                  <use href="/artwork.svg#ge2fe449171" />
                </svg>
              </i>
            </span>
          </span>
          <b>답글 4개</b>
          <span className="mut">마지막 20:53</span>
        </button>
        <div className="pa-post-state" />
      </div>
    </>
  );
}
export function SettingsSeH() {
  return (
    <>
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
        <h1>계정과 로그인</h1>
        <span className="grow" />
        <span className="esc">
          <button
            className="ib"
            type="button"
            aria-label="설정 닫기"
            data-return=""
            data-go="channel-text"
          >
            <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
              <use href="/artwork.svg#ga233ce88ca" />
            </svg>
          </button>
          <span aria-hidden="true">ESC</span>
        </span>
        <PartyAccountTools />
      </header>
    </>
  );
}
export function SettingsDiv() {
  return (
    <>
      <div>
        <div className="row">
          <p className="h2 grow">로그인한 기기</p>
          <button className="btn qui dg" type="button">
            다른 기기 모두 로그아웃
          </button>
        </div>
        <ul className="ls">
          <li className="li">
            <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
              <use href="/artwork.svg#gdee387461d" />
            </svg>
            <div className="grow">
              <p className="t str">Windows 데스크톱 앱</p>
              <p className="t sm mut">서울, 지금 사용 중</p>
            </div>
            <span className="sm mut">이 기기</span>
          </li>
          <li className="li">
            <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
              <use href="/artwork.svg#g757a678fdf" />
            </svg>
            <div className="grow">
              <p className="t str">MacBook, Chrome</p>
              <p className="t sm mut">서울, 2시간 전</p>
            </div>
            <button className="btn" type="button">
              로그아웃
            </button>
          </li>
          <li className="li">
            <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
              <use href="/artwork.svg#gd9310b637a" />
            </svg>
            <div className="grow">
              <p className="t str">Android, Chrome</p>
              <p className="t sm mut">부산, 12월 3일</p>
            </div>
            <button className="btn" type="button">
              로그아웃
            </button>
          </li>
        </ul>
      </div>
    </>
  );
}
