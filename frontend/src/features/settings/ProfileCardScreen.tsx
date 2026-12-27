import { useRoomPeople, useDemo } from "../../app/store";
import { Avatar } from "../../shared/Avatar";
import type { CSSProperties } from "react";
import { Agent } from "../agent/Agent";
import { MiniBar } from "../call/Controls";
import { Composer } from "../chat/Conversation";
import {
  ChatPageHeader2,
  ChatTools,
  ChatTools2,
  FriendsTools,
  SettingsMb,
} from "../../shared/layouts";
import { ServerSidebar } from "../workspace/ServerSidebar";
export function ProfileCardScreen() {
  const people = useRoomPeople();
  const selected = useDemo((s) => s.selected);
  const [name, lang] = people[selected];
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
                    <li
                      data-sender="alex"
                      className="p-alex rev-message"
                      data-post-key="row5"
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
                  </ul>
                  <Composer kind="text" />
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>
      <div
        role="dialog"
        aria-label="프로필"
        className="pop t-r"
        style={{
          width: "320px",
          paddingTop: "0px",
          paddingRight: "0px",
          paddingBottom: "0px",
          paddingLeft: "0px",
          overflowX: "hidden",
          overflowY: "auto",
          left: "340px",
          top: "min(220px, 15vh)",
          maxHeight: "80vh",
        }}
      >
        <div style={{ height: "72px" }} />
        <div className="col" style={{ rowGap: "12px", columnGap: "12px" }}>
          <div
            style={
              {
                marginTop: "-36px",
                "--bg-side": "var(--bg-raise)",
              } as CSSProperties
            }
          >
            <Avatar id={selected} size={72} />
          </div>
          <div>
            <p className="h1">{name}</p>
            <p className="mut sm num">#0317</p>
          </div>
          <p>주말 저녁엔 거의 접속해 있어요. 저격보다 돌격.</p>
          <div className="row">
            <svg className="ic s" viewBox="0 0 24 24" aria-hidden="true">
              <use href="/artwork.svg#ge5c7a0ac8a" />
            </svg>
            <span className="grow">배틀그라운드, 24분째</span>
          </div>
          <div className="row">
            <svg className="ic s" viewBox="0 0 24 24" aria-hidden="true">
              <use href="/artwork.svg#gaf9882b168" />
            </svg>
            <span>사용 언어 · {lang}</span>
          </div>
          <div className="row g4">
            <span
              className="dot"
              style={{ "--h": "var(--hue-3)" } as CSSProperties}
            />
            <span className="sm">파티장</span>
          </div>
          <div className="row">
            <button className="btn pri" type="button" data-go="dm">
              <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                <use href="/artwork.svg#gfc1cb0db77" />
              </svg>
              메시지
            </button>
            <button className="btn" type="button" data-go="dm-call">
              <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                <use href="/artwork.svg#ga5f1e0326e" />
              </svg>
              통화
            </button>
            <button className="ib" type="button" aria-label="더 보기">
              <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                <use href="/artwork.svg#g8778fd626b" />
              </svg>
            </button>
          </div>
        </div>
      </div>
      <Agent />
    </>
  );
}
