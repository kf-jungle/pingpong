import type { CSSProperties } from "react";
import { Agent } from "../agent/Agent";
import { MiniBar } from "../call/Controls";
import { Composer } from "../chat/Conversation";
import {
  ChatPageHeader2,
  ChatTools2,
  FriendsTools,
} from "../../shared/layouts";
import { ServerSidebar } from "../workspace/ServerSidebar";
export function MentionScreen() {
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
                  <ul className="tx-list sm" data-fit="s">
                    <li
                      data-sender="ken"
                      className="rev-message"
                      data-post-key="row6"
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
                    <li data-sender="seo" className="" data-post-key="row7">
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
                      data-post-key="row8"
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
                    <li data-sender="seo" className="ping" data-post-key="row9">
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
                    <li
                      data-sender="min"
                      className="ping"
                      data-post-key="row10"
                    >
                      <span className="av a36">
                        <i style={{ "--h": "var(--hue-5)" } as CSSProperties}>
                          <svg viewBox="0 0 40 40" aria-hidden="true">
                            <use href="/artwork.svg#g45b96cb08a" />
                          </svg>
                        </i>
                      </span>
                      <div className="mb">
                        <div className="hd1">
                          <span className="who">
                            <b>민재</b>
                            <span className="lang" data-l="KO">
                              KO
                            </span>
                          </span>
                          <time>20:49</time>
                        </div>
                        <p>
                          <span className="at">@도윤</span>{" "}
                          <span className="at">@파티장</span>
                          {" 오늘 로비 말고 "}
                          <span className="at">#스쿼드 1</span>에서 모여요
                        </p>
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
      <Agent />
    </>
  );
}
