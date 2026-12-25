import type { CSSProperties } from "react";
import {
  AudioMode,
  CallHeader,
  FoldedControls,
  Participants,
} from "../call/Controls";
import { ServerSidebar } from "../workspace/ServerSidebar";
export function CorrectedScreen() {
  return (
    <>
      <div
        className="gd"
        style={{
          gridTemplateColumns: "272px minmax(0px, 1fr)",
          gridTemplateRows: "minmax(0px, 1fr)",
          gridTemplateAreas: '"s m"',
        }}
        inert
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
        <div
          className="rg mn t-m"
          style={{
            gridRowStart: "m",
            gridColumnStart: "m",
            gridRowEnd: "m",
            gridColumnEnd: "m",
          }}
        >
          <div
            className="gd"
            style={{
              gridTemplateColumns: "minmax(0px, 1fr)",
              gridTemplateRows: "76px 94px minmax(0px, 1fr) 86px",
              gridTemplateAreas: '"h" "p" "c" "k"',
            }}
          >
            <section
              className="rg t-m"
              data-k="hd.session"
              data-r="통화 헤더"
              style={{
                gridRowStart: "h",
                gridColumnStart: "h",
                gridRowEnd: "h",
                gridColumnEnd: "h",
              }}
            >
              <div className="in">
                <CallHeader />
              </div>
            </section>
            <section
              className="rg t-m"
              data-k="pp.members"
              data-r="참여자"
              style={{
                gridRowStart: "p",
                gridColumnStart: "p",
                gridRowEnd: "p",
                gridColumnEnd: "p",
              }}
            >
              <div className="in">
                <Participants />
              </div>
            </section>
            <section
              className="rg t-m"
              data-k="cp.script"
              data-r="실시간 통역"
              style={{
                gridRowStart: "c",
                gridColumnStart: "c",
                gridRowEnd: "c",
                gridColumnEnd: "c",
              }}
            >
              <div className="in">
                <div className="rev-conversation">
                  <section className="sy-script">
                    <header>
                      <h2>실시간 통역</h2>
                      <AudioMode />
                    </header>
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
                            <i
                              style={{ "--h": "var(--hue-0)" } as CSSProperties}
                            >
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
                          <span className="rev-main">
                            에란겔이네, 어디로 내릴까?
                          </span>
                          <span className="pa-sent" role="status" />
                        </div>
                        <button
                          className="rev-fix"
                          type="button"
                          data-meaning="21:02:08"
                        >
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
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
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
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
                            <i
                              style={{ "--h": "var(--hue-3)" } as CSSProperties}
                            >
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
                              <svg
                                className="ic"
                                viewBox="0 0 24 24"
                                aria-hidden="true"
                              >
                                <use href="/artwork.svg#gaf9882b168" />
                              </svg>
                              <span>원문</span>
                            </button>
                          </div>
                          <span className="rev-main">
                            두 명 따라온다, 서쪽이야
                          </span>
                          <span className="ox rev-source" lang="en">
                            Two following us, west side
                          </span>
                          <span className="pa-sent" role="status">
                            {"교정 완료 · 두 명 따라온다, 서쪽이야 "}
                            <button
                              type="button"
                              className="pp-link"
                              data-meaning="21:02:41"
                            >
                              Alex의 화면 보기
                            </button>
                          </span>
                        </div>
                        <button
                          className="rev-fix"
                          type="button"
                          data-flag="21:02:41"
                          disabled
                        >
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
                            <use href="/artwork.svg#g614b95e7d4" />
                          </svg>
                          요청 완료
                        </button>
                        <button
                          type="button"
                          className="quick-more"
                          aria-label="메시지 더 보기"
                          data-quick=""
                          aria-haspopup="menu"
                          aria-expanded="false"
                        >
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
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
                            <i
                              style={{ "--h": "var(--hue-0)" } as CSSProperties}
                            >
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
                          <span className="rev-main">
                            나 구급상자 두 개 있어
                          </span>
                          <span className="pa-sent" role="status" />
                        </div>
                        <button
                          className="rev-fix"
                          type="button"
                          data-meaning="21:03:02"
                        >
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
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
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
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
                            <i
                              style={{ "--h": "var(--hue-3)" } as CSSProperties}
                            >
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
                              <svg
                                className="ic"
                                viewBox="0 0 24 24"
                                aria-hidden="true"
                              >
                                <use href="/artwork.svg#gaf9882b168" />
                              </svg>
                              <span>원문</span>
                            </button>
                          </div>
                          <span className="rev-main">
                            3레벨 조끼 있어, 필요한 사람?
                          </span>
                          <span className="ox rev-source" lang="en">
                            Level 3 vest here, anyone need it?
                          </span>
                          <span className="pa-sent" role="status" />
                        </div>
                        <button
                          className="rev-fix"
                          type="button"
                          data-flag="21:03:20"
                        >
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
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
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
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
                            <i
                              style={{ "--h": "var(--hue-3)" } as CSSProperties}
                            >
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
                              <svg
                                className="ic"
                                viewBox="0 0 24 24"
                                aria-hidden="true"
                              >
                                <use href="/artwork.svg#gaf9882b168" />
                              </svg>
                              <span>원문</span>
                            </button>
                          </div>
                          <span className="rev-main">
                            좋아, 탄약 남는 사람 있어?
                          </span>
                          <span className="ox rev-source" lang="en">
                            Nice, anyone got spare ammo?
                          </span>
                          <span className="pa-sent" role="status" />
                        </div>
                        <button
                          className="rev-fix"
                          type="button"
                          data-flag="21:03:46"
                        >
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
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
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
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
                            <i
                              style={{ "--h": "var(--hue-0)" } as CSSProperties}
                            >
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
                          <span className="rev-main">
                            들어가지 마, 뒤에서 온다
                          </span>
                          <span className="pa-sent" role="status" />
                        </div>
                        <button
                          className="rev-fix"
                          type="button"
                          data-meaning="21:03:58"
                        >
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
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
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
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
                            <i
                              style={{ "--h": "var(--hue-0)" } as CSSProperties}
                            >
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
                              <svg
                                className="ic"
                                viewBox="0 0 24 24"
                                aria-hidden="true"
                              >
                                <use href="/artwork.svg#g4efcf3a38c" />
                              </svg>
                              확인 요청
                            </button>
                          </div>
                          <span className="rev-main">쟤 개피야.</span>
                          <span className="pa-sent" role="status" />
                        </div>
                        <button
                          className="rev-fix"
                          type="button"
                          data-meaning="21:04:04"
                        >
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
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
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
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
                            <i
                              style={{ "--h": "var(--hue-3)" } as CSSProperties}
                            >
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
                              <svg
                                className="ic"
                                viewBox="0 0 24 24"
                                aria-hidden="true"
                              >
                                <use href="/artwork.svg#gaf9882b168" />
                              </svg>
                              <span>원문</span>
                            </button>
                          </div>
                          <span className="rev-main">
                            바위 뒤에 적 두 명 있어.
                          </span>
                          <span className="ox rev-source" lang="en">
                            Two enemies behind the rock.
                          </span>
                          <span className="pa-sent" role="status" />
                        </div>
                        <button
                          className="rev-fix"
                          type="button"
                          data-flag="21:04:06"
                        >
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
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
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
                            <use href="/artwork.svg#g8778fd626b" />
                          </svg>
                        </button>
                      </li>
                    </ol>
                  </section>
                </div>
              </div>
            </section>
            <section
              className="rg t-m"
              data-k="ct.controls"
              data-r="통화 제어"
              style={{
                gridRowStart: "k",
                gridColumnStart: "k",
                gridRowEnd: "k",
                gridColumnEnd: "k",
              }}
            >
              <div className="in">
                <FoldedControls />
              </div>
            </section>
          </div>
        </div>
      </div>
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
          aria-label="Alex의 화면 · 통역 확인 요청"
        >
          <header className="dlg-h">
            <h2 className="grow">Alex의 화면 · 통역 확인 요청</h2>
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
            <div className="pa-meaning">
              <small>화자가 한 말</small>
              <p>두 명 따라온다, 서쪽이야</p>
              <small>상대에게 전달된 뜻</small>
              <div className="pa-trans">
                <span>한국어</span>
                <div>
                  <del>두 명 따라온다, 서쪽이야</del>
                  <br />
                  <b>두 명 따라온다, 서쪽이야</b>
                </div>
              </div>
              <p className="pp-note">
                용어집 갱신 완료 · 다음 발화부터 적용돼요.
              </p>
              <p className="pa-notice">
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#g614b95e7d4" />
                </svg>
                도윤님이 통역 확인을 요청했어요. · 교정 완료
              </p>
            </div>
          </div>
          <footer className="dlg-f">
            <button type="button" className="btn qui" data-dismiss="">
              취소
            </button>
            <button type="button" className="btn pri" data-confirm="">
              뜻 바로잡기
            </button>
          </footer>
        </section>
      </div>
    </>
  );
}
