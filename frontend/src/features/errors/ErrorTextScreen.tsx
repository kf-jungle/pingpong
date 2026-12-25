import type { CSSProperties } from "react";
import { MiniBar } from "../call/Controls";
import { Composer } from "../chat/Conversation";
import {
  ChatPageHeader2,
  ChatTools,
  ChatTools2,
  FriendsTools,
  ModerationMb,
  SettingsMb,
} from "../../shared/layouts";
import { ServerSidebar } from "../workspace/ServerSidebar";
export function ErrorTextScreen() {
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
              <ChatPageHeader2 />
              <MiniBar />
              <button type="button" className="pinb">
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#gf834555f8c" />
                </svg>
                <span className="t">
                  <b>오늘 21:00 집합</b>, 로비 채널. 늦으면 여기에 남겨 주세요
                </span>
                <span className="mut">고정한 메시지 보기</span>
              </button>
              <div className="pg-b">
                <div className="tx">
                  <ul className="tx-list rev-feed">
                    <li data-sender="seo" className="" data-post-key="row0">
                      <span className="av a36">
                        <i style={{ "--h": "var(--hue-2)" } as CSSProperties}>
                          <svg viewBox="0 0 40 40" aria-hidden="true">
                            <use href="/artwork.svg#g2738321280" />
                          </svg>
                        </i>
                      </span>
                      <div className="mb">
                        <div className="hd1">
                          <span className="who">
                            <b>서아</b>
                            <span className="lang" data-l="KO">
                              KO
                            </span>
                          </span>
                          <time>20:41</time>
                        </div>
                        <p>오늘 9시에 로비에서 모여요</p>
                        <div className="rx">
                          <button
                            type="button"
                            className="on"
                            aria-pressed="true"
                          >
                            {"👍 "}
                            <span className="num">4</span>
                          </button>
                          <button
                            type="button"
                            className=""
                            aria-pressed="false"
                          >
                            {"🔥 "}
                            <span className="num">2</span>
                          </button>
                        </div>
                        <div className="pa-post-state" />
                      </div>
                      <FriendsTools />
                    </li>
                    <li
                      data-sender="mia"
                      className="rev-message"
                      data-post-key="row1"
                    >
                      <span className="av a36">
                        <i style={{ "--h": "var(--hue-5)" } as CSSProperties}>
                          <svg viewBox="0 0 40 40" aria-hidden="true">
                            <use href="/artwork.svg#g6df2d0b1a3" />
                          </svg>
                        </i>
                      </span>
                      <div className="mb">
                        <div className="hd1">
                          <span className="who">
                            <b>Mia</b>
                            <span className="lang" data-l="EN">
                              EN
                            </span>
                          </span>
                          <time>20:43</time>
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
                        <p className="rev-main">저는 30분쯤 늦을 것 같아요</p>
                        <span className="ox rev-source" lang="en">
                          I might be 30 minutes late
                        </span>
                        <div className="pa-post-state" />
                      </div>
                      <ChatTools2 />
                    </li>
                    <li
                      data-sender="haru"
                      className="rev-message"
                      data-post-key="row2"
                    >
                      <span className="av a36">
                        <i style={{ "--h": "var(--hue-1)" } as CSSProperties}>
                          <svg viewBox="0 0 40 40" aria-hidden="true">
                            <use href="/artwork.svg#g843f3160f8" />
                          </svg>
                        </i>
                      </span>
                      <ModerationMb />
                      <ChatTools2 />
                    </li>
                    <li
                      data-sender="yu"
                      className="rev-message"
                      data-post-key="row3"
                    >
                      <span className="av a36">
                        <i style={{ "--h": "var(--hue-4)" } as CSSProperties}>
                          <svg viewBox="0 0 40 40" aria-hidden="true">
                            <use href="/artwork.svg#ge2fe449171" />
                          </svg>
                        </i>
                      </span>
                      <div className="mb">
                        <div className="hd1">
                          <span className="who">
                            <b>
                              <span lang="zh">小雨</span>
                            </b>
                            <span className="lang" data-l="ZH">
                              ZH
                            </span>
                          </span>
                          <time>20:46</time>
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
                        <p className="rev-main">지난번 그 맵 또 하나요?</p>
                        <span className="ox rev-source" lang="zh">
                          还打上次那张图吗？
                        </span>
                        <div className="pa-post-state" />
                      </div>
                      <ChatTools2 />
                    </li>
                    <li data-sender="me" className="" data-post-key="row4">
                      <span className="av a36">
                        <i style={{ "--h": "var(--hue-0)" } as CSSProperties}>
                          <svg viewBox="0 0 40 40" aria-hidden="true">
                            <use href="/artwork.svg#g41c20931cc" />
                          </svg>
                        </i>
                      </span>
                      <div className="mb">
                        <div className="hd1">
                          <span className="who">
                            <b>도윤</b>
                            <span className="lang" data-l="KO">
                              KO
                            </span>
                          </span>
                          <time>20:47</time>
                        </div>
                        <p>아니요, 오늘은 에란겔만요</p>
                        <div className="pa-post-state" />
                      </div>
                      <ChatTools />
                    </li>
                    <li className="nw">
                      <span>여기부터 새 메시지 5개</span>
                      <button type="button">읽음으로 표시</button>
                    </li>
                    <li
                      data-sender="alex"
                      className="rev-message"
                      data-post-key="row6"
                    >
                      <span className="av a36">
                        <i style={{ "--h": "var(--hue-3)" } as CSSProperties}>
                          <svg viewBox="0 0 40 40" aria-hidden="true">
                            <use href="/artwork.svg#g34ac75384b" />
                          </svg>
                        </i>
                      </span>
                      <SettingsMb />
                      <ChatTools2 />
                    </li>
                    <li
                      data-sender="ken"
                      className="rev-message"
                      data-post-key="row7"
                    >
                      <span className="av a36">
                        <i style={{ "--h": "var(--hue-2)" } as CSSProperties}>
                          <svg viewBox="0 0 40 40" aria-hidden="true">
                            <use href="/artwork.svg#g1d0dc15627" />
                          </svg>
                        </i>
                      </span>
                      <div className="mb">
                        <div className="hd1">
                          <span className="who">
                            <b>Kenji</b>
                            <span className="lang" data-l="JA">
                              JA
                            </span>
                          </span>
                          <time>20:52</time>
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
                        <p className="rev-main">봤어요, 북쪽 다리는 피하죠</p>
                        <span className="ox rev-source" lang="ja">
                          見ました、北の橋は避けよう
                        </span>
                        <div className="pa-post-state" />
                      </div>
                      <ChatTools2 />
                    </li>
                    <li data-sender="seo" className="" data-post-key="row8">
                      <span className="av a36">
                        <i style={{ "--h": "var(--hue-2)" } as CSSProperties}>
                          <svg viewBox="0 0 40 40" aria-hidden="true">
                            <use href="/artwork.svg#g2738321280" />
                          </svg>
                        </i>
                      </span>
                      <div className="mb">
                        <div className="hd1">
                          <span className="who">
                            <b>서아</b>
                            <span className="lang" data-l="KO">
                              KO
                            </span>
                          </span>
                          <time>20:55</time>
                        </div>
                        <p>
                          용어집에 지명을 넣었어요. 통역이 이제 제대로 읽어요
                        </p>
                        <div className="pa-post-state" />
                      </div>
                      <FriendsTools />
                    </li>
                    <li
                      data-sender="yu"
                      className="rev-message"
                      data-post-key="row9"
                    >
                      <span className="av a36">
                        <i style={{ "--h": "var(--hue-4)" } as CSSProperties}>
                          <svg viewBox="0 0 40 40" aria-hidden="true">
                            <use href="/artwork.svg#ge2fe449171" />
                          </svg>
                        </i>
                      </span>
                      <div className="mb">
                        <div className="hd1">
                          <span className="who">
                            <b>
                              <span lang="zh">小雨</span>
                            </b>
                            <span className="lang" data-l="ZH">
                              ZH
                            </span>
                          </span>
                          <time>20:58</time>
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
                        <p className="rev-main">좋아요, 곧 들어갈게요</p>
                        <span className="ox rev-source" lang="zh">
                          好的，马上来
                        </span>
                        <div className="pa-post-state" />
                      </div>
                      <ChatTools2 />
                    </li>
                    <li
                      data-sender="seo"
                      className="ping"
                      data-post-key="row10"
                    >
                      <span className="av a36">
                        <i style={{ "--h": "var(--hue-2)" } as CSSProperties}>
                          <svg viewBox="0 0 40 40" aria-hidden="true">
                            <use href="/artwork.svg#g2738321280" />
                          </svg>
                        </i>
                      </span>
                      <div className="mb">
                        <div className="hd1">
                          <span className="who">
                            <b>서아</b>
                            <span className="lang" data-l="KO">
                              KO
                            </span>
                          </span>
                          <time>20:59</time>
                        </div>
                        <p>
                          {"로비 열어 뒀어요. "}
                          <span className="at">@도윤</span>
                          {" 먼저 들어와 있어요"}
                        </p>
                        <div className="rx">
                          <button
                            type="button"
                            className=""
                            aria-pressed="false"
                          >
                            {"👌 "}
                            <span className="num">3</span>
                          </button>
                        </div>
                        <div className="pa-post-state" />
                      </div>
                      <FriendsTools />
                    </li>
                  </ul>
                  <Composer kind="text" />
                </div>
              </div>
            </div>
          </div>
        </section>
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
          aria-label="권한이 부족해요"
        >
          <header className="dlg-h">
            <h2 className="grow">권한이 부족해요</h2>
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
            <p className="pp-note">
              비공개 채널이에요. 서버 관리자에게 접근을 요청해 주세요.
            </p>
          </div>
          <footer className="dlg-f">
            <button type="button" className="btn qui" data-dismiss="">
              닫기
            </button>
          </footer>
        </section>
      </div>
    </>
  );
}
