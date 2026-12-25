import { useDemo } from "../../app/store";
import type { CSSProperties } from "react";
import { VoiceRoomMain } from "./common";
import { GlossaryRegion2 } from "./glossary";
import { MiniBar } from "../../features/call/Controls";
import { PartyAccountTools } from "./party";
import { ServerSidebar } from "../../features/workspace/ServerSidebar";
export function CallLayout() {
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
          data-k="ch.hub"
          data-r="서버와 채널"
          style={{
            gridRowStart: "s",
            gridColumnStart: "s",
            gridRowEnd: "s",
            gridColumnEnd: "s",
          }}
        >
          <div className="in">
            <ServerSidebar />
          </div>
        </section>
        <GlossaryRegion2 />
      </div>
    </>
  );
}
export function CallSyLog() {
  return (
    <>
      <ol className="sy-log" aria-label="실시간 통역 스크립트">
        <li
          className="sy-line rev-message"
          data-sender="me"
          data-time="21:02:08"
        >
          <button
            className="rev-face"
            type="button"
            aria-label="도윤 설정"
            data-go="status-menu"
          >
            <span className="av a40">
              <i style={{ "--h": "var(--hue-0)" } as CSSProperties}>
                <svg viewBox="0 0 40 40" aria-hidden="true">
                  <use href="/artwork.svg#g41c20931cc" />
                </svg>
              </i>
            </span>
          </button>
          <div className="sy-words">
            <div className="rev-by">
              <b>도윤 (나)</b>
              <time>21:02</time>
            </div>
            <span className="rev-main">에란겔이네, 어디로 내릴까?</span>
            <span className="pa-sent" role="status" />
          </div>
          <button className="rev-fix" type="button" data-meaning="21:02:08">
            <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
              <use href="/artwork.svg#gaf9882b168" />
            </svg>
            전달된 뜻 보기
          </button>
          <button
            type="button"
            className="quick-more"
            aria-label="메시지 더 보기"
            data-quick=""
            aria-haspopup="menu"
            aria-expanded="false"
          >
            <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
              <use href="/artwork.svg#g8778fd626b" />
            </svg>
          </button>
        </li>
        <li
          className="sy-line rev-message"
          data-sender="alex"
          data-time="21:02:41"
        >
          <button
            className="rev-face"
            type="button"
            aria-label="Alex 설정"
            data-person="alex"
            data-go="call-member"
          >
            <span className="av a40">
              <i style={{ "--h": "var(--hue-3)" } as CSSProperties}>
                <svg viewBox="0 0 40 40" aria-hidden="true">
                  <use href="/artwork.svg#g34ac75384b" />
                </svg>
              </i>
            </span>
          </button>
          <div className="sy-words">
            <div className="rev-by">
              <b>Alex</b>
              <time>21:02</time>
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
            <span className="rev-main">두 명 따라온다, 서쪽이야</span>
            <span className="ox rev-source" lang="en">
              Two following us, west side
            </span>
            <span className="pa-sent" role="status" />
          </div>
          <button className="rev-fix" type="button" data-flag="21:02:41">
            <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
              <use href="/artwork.svg#g4efcf3a38c" />
            </svg>
            이상해요
          </button>
          <button
            type="button"
            className="quick-more"
            aria-label="메시지 더 보기"
            data-quick=""
            aria-haspopup="menu"
            aria-expanded="false"
          >
            <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
              <use href="/artwork.svg#g8778fd626b" />
            </svg>
          </button>
        </li>
        <li
          className="sy-line rev-message"
          data-sender="me"
          data-time="21:03:02"
        >
          <button
            className="rev-face"
            type="button"
            aria-label="도윤 설정"
            data-go="status-menu"
          >
            <span className="av a40">
              <i style={{ "--h": "var(--hue-0)" } as CSSProperties}>
                <svg viewBox="0 0 40 40" aria-hidden="true">
                  <use href="/artwork.svg#g41c20931cc" />
                </svg>
              </i>
            </span>
          </button>
          <div className="sy-words">
            <div className="rev-by">
              <b>도윤 (나)</b>
              <time>21:03</time>
            </div>
            <span className="rev-main">나 구급상자 두 개 있어</span>
            <span className="pa-sent" role="status" />
          </div>
          <button className="rev-fix" type="button" data-meaning="21:03:02">
            <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
              <use href="/artwork.svg#gaf9882b168" />
            </svg>
            전달된 뜻 보기
          </button>
          <button
            type="button"
            className="quick-more"
            aria-label="메시지 더 보기"
            data-quick=""
            aria-haspopup="menu"
            aria-expanded="false"
          >
            <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
              <use href="/artwork.svg#g8778fd626b" />
            </svg>
          </button>
        </li>
        <li
          className="sy-line rev-message"
          data-sender="alex"
          data-time="21:03:20"
        >
          <button
            className="rev-face"
            type="button"
            aria-label="Alex 설정"
            data-person="alex"
            data-go="call-member"
          >
            <span className="av a40">
              <i style={{ "--h": "var(--hue-3)" } as CSSProperties}>
                <svg viewBox="0 0 40 40" aria-hidden="true">
                  <use href="/artwork.svg#g34ac75384b" />
                </svg>
              </i>
            </span>
          </button>
          <div className="sy-words">
            <div className="rev-by">
              <b>Alex</b>
              <time>21:03</time>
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
            <span className="rev-main">3레벨 조끼 있어, 필요한 사람?</span>
            <span className="ox rev-source" lang="en">
              Level 3 vest here, anyone need it?
            </span>
            <span className="pa-sent" role="status" />
          </div>
          <button className="rev-fix" type="button" data-flag="21:03:20">
            <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
              <use href="/artwork.svg#g4efcf3a38c" />
            </svg>
            이상해요
          </button>
          <button
            type="button"
            className="quick-more"
            aria-label="메시지 더 보기"
            data-quick=""
            aria-haspopup="menu"
            aria-expanded="false"
          >
            <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
              <use href="/artwork.svg#g8778fd626b" />
            </svg>
          </button>
        </li>
        <li
          className="sy-line rev-message"
          data-sender="alex"
          data-time="21:03:46"
        >
          <button
            className="rev-face"
            type="button"
            aria-label="Alex 설정"
            data-person="alex"
            data-go="call-member"
          >
            <span className="av a40">
              <i style={{ "--h": "var(--hue-3)" } as CSSProperties}>
                <svg viewBox="0 0 40 40" aria-hidden="true">
                  <use href="/artwork.svg#g34ac75384b" />
                </svg>
              </i>
            </span>
          </button>
          <div className="sy-words">
            <div className="rev-by">
              <b>Alex</b>
              <time>21:03</time>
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
            <span className="rev-main">좋아, 탄약 남는 사람 있어?</span>
            <span className="ox rev-source" lang="en">
              Nice, anyone got spare ammo?
            </span>
            <span className="pa-sent" role="status" />
          </div>
          <button className="rev-fix" type="button" data-flag="21:03:46">
            <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
              <use href="/artwork.svg#g4efcf3a38c" />
            </svg>
            이상해요
          </button>
          <button
            type="button"
            className="quick-more"
            aria-label="메시지 더 보기"
            data-quick=""
            aria-haspopup="menu"
            aria-expanded="false"
          >
            <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
              <use href="/artwork.svg#g8778fd626b" />
            </svg>
          </button>
        </li>
        <li
          className="sy-line rev-message"
          data-sender="me"
          data-time="21:03:58"
        >
          <button
            className="rev-face"
            type="button"
            aria-label="도윤 설정"
            data-go="status-menu"
          >
            <span className="av a40">
              <i style={{ "--h": "var(--hue-0)" } as CSSProperties}>
                <svg viewBox="0 0 40 40" aria-hidden="true">
                  <use href="/artwork.svg#g41c20931cc" />
                </svg>
              </i>
            </span>
          </button>
          <div className="sy-words">
            <div className="rev-by">
              <b>도윤 (나)</b>
              <time>21:03</time>
            </div>
            <span className="rev-main">들어가지 마, 뒤에서 온다</span>
            <span className="pa-sent" role="status" />
          </div>
          <button className="rev-fix" type="button" data-meaning="21:03:58">
            <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
              <use href="/artwork.svg#gaf9882b168" />
            </svg>
            전달된 뜻 보기
          </button>
          <button
            type="button"
            className="quick-more"
            aria-label="메시지 더 보기"
            data-quick=""
            aria-haspopup="menu"
            aria-expanded="false"
          >
            <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
              <use href="/artwork.svg#g8778fd626b" />
            </svg>
          </button>
        </li>
        <li
          className="sy-line rev-message"
          data-sender="me"
          data-time="21:04:04"
        >
          <button
            className="rev-face"
            type="button"
            aria-label="도윤 설정"
            data-go="status-menu"
          >
            <span className="av a40">
              <i style={{ "--h": "var(--hue-0)" } as CSSProperties}>
                <svg viewBox="0 0 40 40" aria-hidden="true">
                  <use href="/artwork.svg#g41c20931cc" />
                </svg>
              </i>
            </span>
          </button>
          <div className="sy-words">
            <div className="rev-by">
              <b>도윤 (나)</b>
              <time>21:04</time>
              <button
                type="button"
                className="pa-flag"
                data-meaning="21:04:04"
                title="Alex님의 확인 요청"
                aria-label="통역 확인 요청 보기"
              >
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#g4efcf3a38c" />
                </svg>
                확인 요청
              </button>
            </div>
            <span className="rev-main">쟤 개피야.</span>
            <span className="pa-sent" role="status" />
          </div>
          <button className="rev-fix" type="button" data-meaning="21:04:04">
            <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
              <use href="/artwork.svg#gaf9882b168" />
            </svg>
            전달된 뜻 보기
          </button>
          <button
            type="button"
            className="quick-more"
            aria-label="메시지 더 보기"
            data-quick=""
            aria-haspopup="menu"
            aria-expanded="false"
          >
            <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
              <use href="/artwork.svg#g8778fd626b" />
            </svg>
          </button>
        </li>
        <li
          className="sy-line rev-message"
          data-sender="alex"
          data-time="21:04:06"
        >
          <button
            className="rev-face"
            type="button"
            aria-label="Alex 설정"
            data-person="alex"
            data-go="call-member"
          >
            <span className="av a40">
              <i style={{ "--h": "var(--hue-3)" } as CSSProperties}>
                <svg viewBox="0 0 40 40" aria-hidden="true">
                  <use href="/artwork.svg#g34ac75384b" />
                </svg>
              </i>
            </span>
          </button>
          <div className="sy-words">
            <div className="rev-by">
              <b>Alex</b>
              <time>21:04</time>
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
            <span className="rev-main">바위 뒤에 적 두 명 있어.</span>
            <span className="ox rev-source" lang="en">
              Two enemies behind the rock.
            </span>
            <span className="pa-sent" role="status" />
          </div>
          <button className="rev-fix" type="button" data-flag="21:04:06">
            <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
              <use href="/artwork.svg#g4efcf3a38c" />
            </svg>
            이상해요
          </button>
          <button
            type="button"
            className="quick-more"
            aria-label="메시지 더 보기"
            data-quick=""
            aria-haspopup="menu"
            aria-expanded="false"
          >
            <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
              <use href="/artwork.svg#g8778fd626b" />
            </svg>
          </button>
        </li>
      </ol>
    </>
  );
}
export function CallRegion() {
  const { sharing, shareTitle, shareQuality, shareRate } = useDemo();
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
          <div className="pg">
            <header className="ph sy-page-head">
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
              <div className="ph-t">
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#g2df816eedf" />
                </svg>
                <h1>{sharing ? "내 화면 공유" : "Alex의 방송"}</h1>
                <span className="mut t">
                  {sharing
                    ? shareTitle +
                      ", " +
                      shareQuality +
                      " " +
                      shareRate +
                      "프레임"
                    : "배틀그라운드, 1080p 60프레임"}
                </span>
              </div>
              <div className="ph-x">
                <button type="button" className="btn qui" data-pp="viewers">
                  시청자 목록
                </button>
                <button
                  className="ib on"
                  type="button"
                  aria-label="방송 소리"
                  aria-pressed="true"
                >
                  <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                    <use href="/artwork.svg#g4b74248cab" />
                  </svg>
                </button>
                <button
                  className="ib"
                  type="button"
                  aria-label="전체 화면"
                  onClick={() => {
                    if (document.fullscreenElement)
                      void document.exitFullscreen();
                    else
                      void document
                        .querySelector(".wtc")
                        ?.requestFullscreen?.();
                  }}
                >
                  <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                    <use href="/artwork.svg#g73025ffe55" />
                  </svg>
                </button>
                <button className="btn" type="button" data-go="party-call">
                  {sharing ? "공유 종료" : "그만 보기"}
                </button>
              </div>
              <PartyAccountTools />
            </header>
            <MiniBar />
            <div className="pg-b">
              <div className="wtc two1">
                <div className="gm wt1">
                  <svg
                    className="art-s"
                    viewBox="0 0 1440 900"
                    preserveAspectRatio="xMidYMid slice"
                    aria-hidden="true"
                  >
                    <use href="/artwork.svg#g3acf1331a2" />
                  </svg>
                  <p className="cx">내가 왼쪽으로 돌게, 바위에서 엄호해 줘</p>
                  <button type="button" className="ot">
                    <svg
                      className="art-s"
                      viewBox="0 0 480 270"
                      preserveAspectRatio="xMidYMid slice"
                      aria-hidden="true"
                    >
                      <use href="/artwork.svg#g061a9f4d94" />
                    </svg>
                    <span className="rw">
                      <span className="av a24">
                        <i style={{ "--h": "var(--hue-4)" } as CSSProperties}>
                          <svg viewBox="0 0 40 40" aria-hidden="true">
                            <use href="/artwork.svg#ge2fe449171" />
                          </svg>
                        </i>
                      </span>
                      <b>
                        <span lang="zh">小雨</span>
                      </b>
                      의 방송
                    </span>
                  </button>
                </div>
                <aside>
                  <h3>통화 중</h3>
                  <ul className="pp-mini">
                    <li className="play">
                      <span className="av">
                        <i style={{ "--h": "var(--hue-3)" } as CSSProperties}>
                          <svg viewBox="0 0 40 40" aria-hidden="true">
                            <use href="/artwork.svg#g34ac75384b" />
                          </svg>
                        </i>
                      </span>
                      <span className="who">
                        <b>Alex</b>
                        <span className="lang" data-l="EN">
                          EN
                        </span>
                      </span>
                      <span className="wv" aria-hidden="true">
                        <i />
                        <i />
                        <i />
                        <i />
                        <i />
                      </span>
                    </li>
                    <li className="say">
                      <span className="av">
                        <i style={{ "--h": "var(--hue-4)" } as CSSProperties}>
                          <svg viewBox="0 0 40 40" aria-hidden="true">
                            <use href="/artwork.svg#ge2fe449171" />
                          </svg>
                        </i>
                      </span>
                      <span className="who">
                        <b>
                          <span lang="zh">小雨</span>
                        </b>
                        <span className="lang" data-l="ZH">
                          ZH
                        </span>
                      </span>
                      <span className="wv" aria-hidden="true">
                        <i />
                        <i />
                        <i />
                        <i />
                        <i />
                      </span>
                    </li>
                    <li className="">
                      <span className="av">
                        <i style={{ "--h": "var(--hue-1)" } as CSSProperties}>
                          <svg viewBox="0 0 40 40" aria-hidden="true">
                            <use href="/artwork.svg#g843f3160f8" />
                          </svg>
                        </i>
                      </span>
                      <span className="who">
                        <b>Haruto</b>
                        <span className="lang" data-l="JA">
                          JA
                        </span>
                      </span>
                      <span className="wv" aria-hidden="true">
                        <i />
                        <i />
                        <i />
                        <i />
                        <i />
                      </span>
                    </li>
                    <li className="">
                      <span className="av">
                        <i style={{ "--h": "var(--hue-0)" } as CSSProperties}>
                          <svg viewBox="0 0 40 40" aria-hidden="true">
                            <use href="/artwork.svg#g41c20931cc" />
                          </svg>
                        </i>
                      </span>
                      <span className="who">
                        <b>도윤</b>
                        <span className="lang" data-l="KO">
                          KO
                        </span>
                      </span>
                      <span className="wv" aria-hidden="true">
                        <i />
                        <i />
                        <i />
                        <i />
                        <i />
                      </span>
                    </li>
                  </ul>
                  <h3>방송 중</h3>
                  <button type="button" className="wtb on">
                    <svg
                      className="art-s"
                      viewBox="0 0 1440 900"
                      preserveAspectRatio="xMidYMid slice"
                      aria-hidden="true"
                    >
                      <use href="/artwork.svg#g3acf1331a2" />
                    </svg>
                    <span className="t">Alex</span>
                  </button>
                  <button type="button" className="wtb">
                    <svg
                      className="art-s"
                      viewBox="0 0 480 270"
                      preserveAspectRatio="xMidYMid slice"
                      aria-hidden="true"
                    >
                      <use href="/artwork.svg#g061a9f4d94" />
                    </svg>
                    <span className="t">
                      <span lang="zh">小雨</span>
                    </span>
                  </button>
                </aside>
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
export function VoiceRoomLayout() {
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
          data-k="ch.hub"
          data-r="서버와 채널"
          style={{
            gridRowStart: "s",
            gridColumnStart: "s",
            gridRowEnd: "s",
            gridColumnEnd: "s",
          }}
        >
          <div className="in">
            <ServerSidebar />
          </div>
        </section>
        <VoiceRoomMain />
      </div>
    </>
  );
}
export function CallAccountTools() {
  return (
    <>
      <div className="sy-account">
        <button type="button" className="sy-invite" data-go="party-invite">
          <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
            <use href="/artwork.svg#geaa34c8adf" />
          </svg>
          초대
        </button>
        <button
          type="button"
          className="sy-icon"
          data-ui="terms"
          aria-label="용어집"
          title="용어집"
        >
          <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
            <use href="/artwork.svg#g10dd00d9b1" />
          </svg>
        </button>
        <div className="account-fold">
          <button
            type="button"
            className="sy-icon"
            data-ui="settings"
            aria-label="설정"
            title="설정"
          >
            <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
              <use href="/artwork.svg#g1fe29a4cd7" />
            </svg>
          </button>
          <button
            type="button"
            className="mst sy-me"
            aria-label="내 상태 바꾸기"
            aria-haspopup="dialog"
            aria-expanded="false"
            data-go="status-menu"
          >
            <span className="av a40">
              <i style={{ "--h": "var(--hue-0)" } as CSSProperties}>
                <svg viewBox="0 0 40 40" aria-hidden="true">
                  <use href="/artwork.svg#g41c20931cc" />
                </svg>
              </i>
              <span className="st game" />
            </span>
          </button>
        </div>
      </div>
    </>
  );
}
