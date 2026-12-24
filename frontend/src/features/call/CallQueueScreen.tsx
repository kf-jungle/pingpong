import type { CSSProperties } from "react";
import { Agent } from "../agent/Agent";
import {
  AudioMode,
  CallHeader,
  FoldedControls,
  Participants,
} from "../call/Controls";
import { ServerSidebar } from "../workspace/ServerSidebar";
export function CallQueueScreen() {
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
                        data-sender="haru"
                        data-time="21:02:13"
                      >
                        <button
                          className="rev-face"
                          type="button"
                          aria-label="Haruto 설정"
                          data-person="haru"
                          data-go="call-member"
                        >
                          <span className="av a40">
                            <i
                              style={{ "--h": "var(--hue-1)" } as CSSProperties}
                            >
                              <svg viewBox="0 0 40 40" aria-hidden="true">
                                <use href="/artwork.svg#g843f3160f8" />
                              </svg>
                            </i>
                          </span>
                        </button>
                        <div className="sy-words">
                          <div className="rev-by">
                            <b>Haruto</b>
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
                            학교 옥상이 비어 있어
                          </span>
                          <span className="ox rev-source" lang="ja">
                            学校の屋上が空いてる
                          </span>
                          <span className="pa-sent" role="status" />
                        </div>
                        <button
                          className="rev-fix"
                          type="button"
                          data-flag="21:02:13"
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
                        data-sender="yu"
                        data-time="21:02:17"
                      >
                        <button
                          className="rev-face"
                          type="button"
                          aria-label="小雨 설정"
                          data-person="yu"
                          data-go="call-member"
                        >
                          <span className="av a40">
                            <i
                              style={{ "--h": "var(--hue-4)" } as CSSProperties}
                            >
                              <svg viewBox="0 0 40 40" aria-hidden="true">
                                <use href="/artwork.svg#ge2fe449171" />
                              </svg>
                            </i>
                          </span>
                        </button>
                        <div className="sy-words">
                          <div className="rev-by">
                            <b>
                              <span lang="zh">小雨</span>
                            </b>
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
                          <span className="rev-main">좋아, 학교로 가자</span>
                          <span className="ox rev-source" lang="zh">
                            好，去学校
                          </span>
                          <span className="pa-sent" role="status" />
                        </div>
                        <button
                          className="rev-fix"
                          type="button"
                          data-flag="21:02:17"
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
                          <span className="pa-sent" role="status" />
                        </div>
                        <button
                          className="rev-fix"
                          type="button"
                          data-flag="21:02:41"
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
                        data-sender="yu"
                        data-time="21:03:34"
                      >
                        <button
                          className="rev-face"
                          type="button"
                          aria-label="小雨 설정"
                          data-person="yu"
                          data-go="call-member"
                        >
                          <span className="av a40">
                            <i
                              style={{ "--h": "var(--hue-4)" } as CSSProperties}
                            >
                              <svg viewBox="0 0 40 40" aria-hidden="true">
                                <use href="/artwork.svg#ge2fe449171" />
                              </svg>
                            </i>
                          </span>
                        </button>
                        <div className="sy-words">
                          <div className="rev-by">
                            <b>
                              <span lang="zh">小雨</span>
                            </b>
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
                            차 가져왔어, 북쪽 길에 세워 둘게
                          </span>
                          <span className="ox rev-source" lang="zh">
                            车开来了，停在北边路上
                          </span>
                          <span className="pa-sent" role="status" />
                        </div>
                        <button
                          className="rev-fix"
                          type="button"
                          data-flag="21:03:34"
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
                        className="sy-line rev-message canceled"
                        data-sender="haru"
                        data-time="21:05:02"
                      >
                        <button
                          className="rev-face"
                          type="button"
                          aria-label="Haruto 설정"
                          data-person="haru"
                          data-go="call-member"
                        >
                          <span className="av a40">
                            <i
                              style={{ "--h": "var(--hue-1)" } as CSSProperties}
                            >
                              <svg viewBox="0 0 40 40" aria-hidden="true">
                                <use href="/artwork.svg#g843f3160f8" />
                              </svg>
                            </i>
                          </span>
                        </button>
                        <div className="sy-words">
                          <div className="rev-by">
                            <b>Haruto</b>
                            <time>21:05</time>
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
                          <span className="rev-main">창고로 들어가</span>
                          <span className="ox rev-source" lang="ja">
                            倉庫に入れ
                          </span>
                          <span className="sy-note">
                            <svg
                              className="ic"
                              viewBox="0 0 24 24"
                              aria-hidden="true"
                            >
                              <use href="/artwork.svg#ga233ce88ca" />
                            </svg>
                            취소되어 재생하지 않음
                          </span>
                          <span className="pa-sent" role="status" />
                        </div>
                        <button
                          className="rev-fix"
                          type="button"
                          data-flag="21:05:02"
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
                        data-sender="yu"
                        data-time="21:05:04"
                      >
                        <button
                          className="rev-face"
                          type="button"
                          aria-label="小雨 설정"
                          data-person="yu"
                          data-go="call-member"
                        >
                          <span className="av a40">
                            <i
                              style={{ "--h": "var(--hue-4)" } as CSSProperties}
                            >
                              <svg viewBox="0 0 40 40" aria-hidden="true">
                                <use href="/artwork.svg#ge2fe449171" />
                              </svg>
                            </i>
                          </span>
                        </button>
                        <div className="sy-words">
                          <div className="rev-by">
                            <b>
                              <span lang="zh">小雨</span>
                            </b>
                            <time>21:05</time>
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
                            아까 얘긴데, 그때 우리가 너무 일찍 나가서 뒤를 못
                            봤던 것 같아
                          </span>
                          <span className="ox rev-source" lang="zh">
                            刚才那会儿，我们走太早了，没看后面
                          </span>
                          <span className="sy-note">
                            <svg
                              className="ic"
                              viewBox="0 0 24 24"
                              aria-hidden="true"
                            >
                              <use href="/artwork.svg#g2584d798e7" />
                            </svg>
                            3초 넘게 밀려 자막으로만 표시
                          </span>
                          <span className="pa-sent" role="status" />
                        </div>
                        <button
                          className="rev-fix"
                          type="button"
                          data-flag="21:05:04"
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
                        data-sender="haru"
                        data-time="21:05:06"
                      >
                        <button
                          className="rev-face"
                          type="button"
                          aria-label="Haruto 설정"
                          data-person="haru"
                          data-go="call-member"
                        >
                          <span className="av a40">
                            <i
                              style={{ "--h": "var(--hue-1)" } as CSSProperties}
                            >
                              <svg viewBox="0 0 40 40" aria-hidden="true">
                                <use href="/artwork.svg#g843f3160f8" />
                              </svg>
                            </i>
                          </span>
                        </button>
                        <div className="sy-words">
                          <div className="rev-by">
                            <b>Haruto</b>
                            <time>21:05</time>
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
                          <span className="rev-main">취소, 들어가지 마</span>
                          <span className="ox rev-source" lang="ja">
                            キャンセル、入るな
                          </span>
                          <span className="sy-note">
                            <svg
                              className="ic"
                              viewBox="0 0 24 24"
                              aria-hidden="true"
                            >
                              <use href="/artwork.svg#g333ab5ea7f" />
                            </svg>
                            다음 차례
                          </span>
                          <span className="pa-sent" role="status" />
                        </div>
                        <button
                          className="rev-fix"
                          type="button"
                          data-flag="21:05:06"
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
                        data-time="21:05:07"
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
                            <time>21:05</time>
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
                          <span className="rev-main">뒤에 한 명 붙었어!</span>
                          <span className="ox rev-source" lang="en">
                            One right behind us!
                          </span>
                          <span className="sy-note">
                            <svg
                              className="ic"
                              viewBox="0 0 24 24"
                              aria-hidden="true"
                            >
                              <use href="/artwork.svg#g61815fdb82" />
                            </svg>
                            긴급이라 먼저 재생
                          </span>
                          <span className="pa-sent" role="status" />
                        </div>
                        <button
                          className="rev-fix"
                          type="button"
                          data-flag="21:05:07"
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
      <Agent />
    </>
  );
}
