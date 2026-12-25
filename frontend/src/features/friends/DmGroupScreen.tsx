import { useState } from "react";
import type { CSSProperties } from "react";
import { Agent } from "../agent/Agent";
import { CallCorner, MiniBar } from "../call/Controls";
import { Composer, Messages } from "../chat/Conversation";
import {
  ChatServerMenu,
  ChatTools2,
  FriendsTools,
  PartyAccountTools,
} from "../../shared/layouts";
export function DmGroupScreen() {
  const [calling, setCalling] = useState(false);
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
            <aside className="sy-side">
              <div className="sy-server">
                <button
                  type="button"
                  data-ui="servers"
                  aria-expanded="false"
                  aria-label="서버 전환, 홈"
                >
                  <img className="sy-mark" src="/pingpong.svg" alt="PingPong" />
                  <b className="t">홈</b>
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
              <ChatServerMenu />
              <nav className="sy-tree" aria-label="홈">
                <button type="button" className="sy-item" data-go="search">
                  <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                    <use href="/artwork.svg#g9209ec9a2a" />
                  </svg>
                  대화 찾기
                </button>
                <button type="button" className="sy-item" data-go="home">
                  <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                    <use href="/artwork.svg#ge5c7a0ac8a" />
                  </svg>
                  파티 찾기
                </button>
                <button type="button" className="sy-item" data-go="friends">
                  <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                    <use href="/artwork.svg#ga96d0c3a68" />
                  </svg>
                  친구
                </button>
                <button type="button" className="sy-item" data-go="explore">
                  <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                    <use href="/artwork.svg#g39194eed8c" />
                  </svg>
                  게임별 서버
                </button>
                <button
                  type="button"
                  className="sy-item"
                  data-go="server-create"
                >
                  <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                    <use href="/artwork.svg#gf1600a2ef8" />
                  </svg>
                  서버 만들기
                </button>
                <h3>개인 대화</h3>
                <button
                  type="button"
                  className="ch1 dmr"
                  data-peer="alex"
                  data-go="dm"
                >
                  <span className="av a32">
                    <i style={{ "--h": "var(--hue-3)" } as CSSProperties}>
                      <svg viewBox="0 0 40 40" aria-hidden="true">
                        <use href="/artwork.svg#g34ac75384b" />
                      </svg>
                    </i>
                    <span className="st game" />
                  </span>
                  <span className="nm">
                    <span className="t">Alex</span>
                    <span className="mut t">게임 중</span>
                  </span>
                </button>
                <button type="button" className="ch1 dmr on" data-go="dm-group">
                  <span className="av a32 grp">
                    <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                      <use href="/artwork.svg#ga96d0c3a68" />
                    </svg>
                  </span>
                  <span className="nm">
                    <span className="t">주말 스쿼드</span>
                    <span className="mut t">4명</span>
                  </span>
                </button>
                <button
                  type="button"
                  className="ch1 dmr"
                  data-peer="haru"
                  data-go="dm"
                >
                  <span className="av a32">
                    <i style={{ "--h": "var(--hue-1)" } as CSSProperties}>
                      <svg viewBox="0 0 40 40" aria-hidden="true">
                        <use href="/artwork.svg#g843f3160f8" />
                      </svg>
                    </i>
                    <span className="st on" />
                  </span>
                  <span className="nm">
                    <span className="t">Haruto</span>
                    <span className="mut t">로비</span>
                  </span>
                </button>
                <button type="button" className="ch1 dmr" data-go="dm-warning">
                  <span className="av a32">
                    <i style={{ "--h": "var(--hue-3)" } as CSSProperties}>
                      <svg viewBox="0 0 40 40" aria-hidden="true">
                        <use href="/artwork.svg#ga4db0d41ca" />
                      </svg>
                    </i>
                  </span>
                  <span className="nm">
                    <span className="t">PUBG_Event_KR</span>
                    <span className="mut t">모르는 사람</span>
                  </span>
                  <span className="cnt">1</span>
                </button>
              </nav>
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
                    <use href="/artwork.svg#ga96d0c3a68" />
                  </svg>
                  <h1>주말 스쿼드</h1>
                  <span className="mut t">도윤, 서아, 민재, Mia</span>
                </div>
                <div className="ph-x">
                  <button className="ib" type="button" aria-label="음성 통화">
                    <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                      <use href="/artwork.svg#ga5f1e0326e" />
                    </svg>
                  </button>
                  <button
                    className="ib on"
                    type="button"
                    aria-label="사람 추가"
                  >
                    <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                      <use href="/artwork.svg#geaa34c8adf" />
                    </svg>
                  </button>
                </div>
                <PartyAccountTools />
              </header>
              <MiniBar />
              {calling && (
                <div className="group-call" role="status">
                  주말 스쿼드 · 그룹 통화 중 (시연) · 서아, 민재, Mia{" "}
                  <button
                    type="button"
                    className="btn"
                    onClick={() => setCalling(false)}
                  >
                    종료
                  </button>
                </div>
              )}
              <div className="pg-b">
                <div className="tx">
                  <ul className="tx-list top" data-fit="s">
                    <li className="intro">
                      <span className="fs">
                        <span className="av a24">
                          <i style={{ "--h": "var(--hue-2)" } as CSSProperties}>
                            <svg viewBox="0 0 40 40" aria-hidden="true">
                              <use href="/artwork.svg#g2738321280" />
                            </svg>
                          </i>
                        </span>
                        <span className="av a24">
                          <i style={{ "--h": "var(--hue-5)" } as CSSProperties}>
                            <svg viewBox="0 0 40 40" aria-hidden="true">
                              <use href="/artwork.svg#g45b96cb08a" />
                            </svg>
                          </i>
                        </span>
                        <span className="av a24">
                          <i style={{ "--h": "var(--hue-5)" } as CSSProperties}>
                            <svg viewBox="0 0 40 40" aria-hidden="true">
                              <use href="/artwork.svg#g6df2d0b1a3" />
                            </svg>
                          </i>
                        </span>
                        <span className="av a24">
                          <i style={{ "--h": "var(--hue-0)" } as CSSProperties}>
                            <svg viewBox="0 0 40 40" aria-hidden="true">
                              <use href="/artwork.svg#g41c20931cc" />
                            </svg>
                          </i>
                        </span>
                      </span>
                      <h2>주말 스쿼드</h2>
                      <p className="mut">
                        서아, 민재, Mia와 함께하는 대화가 여기서 시작합니다.
                      </p>
                      <div className="rw">
                        <button
                          className="btn"
                          type="button"
                          onClick={() => setCalling(!calling)}
                          aria-pressed={calling}
                        >
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
                            <use href="/artwork.svg#ga5f1e0326e" />
                          </svg>
                          {calling ? "그룹 통화 종료" : "그룹 통화 시작"}
                        </button>
                      </div>
                    </li>
                    <li className="dy">오늘</li>
                    <li data-sender="min" className="" data-post-key="row2">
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
                          <time>18:02</time>
                        </div>
                        <p>토요일에 갈 길 그려 봤어</p>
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
                        <div className="pa-post-state" />
                      </div>
                      <FriendsTools />
                    </li>
                    <li data-sender="min" className="" data-post-key="row3">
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
                          <time>18:20</time>
                        </div>
                        <p>토요일 저녁 다들 돼?</p>
                        <div className="pa-post-state" />
                      </div>
                      <FriendsTools />
                    </li>
                    <li
                      data-sender="mia"
                      className="rev-message"
                      data-post-key="row4"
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
                          <time>18:24</time>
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
                        <p className="rev-main">난 8시 이후면 좋아</p>
                        <span className="ox rev-source" lang="en">
                          After 8 works for me
                        </span>
                        <div className="pa-post-state" />
                      </div>
                      <ChatTools2 />
                    </li>
                    <li data-sender="seo" className="" data-post-key="row5">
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
                          <time>18:31</time>
                        </div>
                        <p>나 30분 늦어</p>
                        <div className="pa-post-state" />
                      </div>
                      <FriendsTools />
                    </li>
                  </ul>
                  <Messages room="group/weekend" />
                  <Composer kind="group" />
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>
      <div
        className="pop t-r"
        style={{ width: "340px", left: "962px", top: "17.5px" }}
      >
        <p className="h2" style={{ marginBottom: "8px" }}>
          함께 대화할 사람
        </p>
        <div className="inp">
          <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
            <use href="/artwork.svg#g9209ec9a2a" />
          </svg>
          <span className="grow t ph">친구 이름</span>
        </div>
        <ul
          style={{
            marginTop: "8px",
            marginRight: "0px",
            marginBottom: "8px",
            marginLeft: "0px",
          }}
        >
          <li>
            <button
              className="mi"
              type="button"
              role="checkbox"
              aria-checked="true"
              style={{ minHeight: "44px" }}
            >
              <span className="av">
                <i style={{ "--h": "var(--hue-2)" } as CSSProperties}>
                  <svg viewBox="0 0 40 40" aria-hidden="true">
                    <use href="/artwork.svg#g2738321280" />
                  </svg>
                </i>
              </span>
              <span className="grow t">서아</span>
              <span className="lang" data-l="KO">
                KO
              </span>
              <span className="ck on">
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#g614b95e7d4" />
                </svg>
              </span>
            </button>
          </li>
          <li>
            <button
              className="mi"
              type="button"
              role="checkbox"
              aria-checked="true"
              style={{ minHeight: "44px" }}
            >
              <span className="av">
                <i style={{ "--h": "var(--hue-5)" } as CSSProperties}>
                  <svg viewBox="0 0 40 40" aria-hidden="true">
                    <use href="/artwork.svg#g45b96cb08a" />
                  </svg>
                </i>
              </span>
              <span className="grow t">민재</span>
              <span className="lang" data-l="KO">
                KO
              </span>
              <span className="ck on">
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#g614b95e7d4" />
                </svg>
              </span>
            </button>
          </li>
          <li>
            <button
              className="mi"
              type="button"
              role="checkbox"
              aria-checked="true"
              style={{ minHeight: "44px" }}
            >
              <span className="av">
                <i style={{ "--h": "var(--hue-5)" } as CSSProperties}>
                  <svg viewBox="0 0 40 40" aria-hidden="true">
                    <use href="/artwork.svg#g6df2d0b1a3" />
                  </svg>
                </i>
              </span>
              <span className="grow t">Mia</span>
              <span className="lang" data-l="EN">
                EN
              </span>
              <span className="ck on">
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#g614b95e7d4" />
                </svg>
              </span>
            </button>
          </li>
          <li>
            <button
              className="mi"
              type="button"
              role="checkbox"
              aria-checked="false"
              style={{ minHeight: "44px" }}
            >
              <span className="av">
                <i style={{ "--h": "var(--hue-3)" } as CSSProperties}>
                  <svg viewBox="0 0 40 40" aria-hidden="true">
                    <use href="/artwork.svg#g34ac75384b" />
                  </svg>
                </i>
              </span>
              <span className="grow t">Alex</span>
              <span className="lang" data-l="EN">
                EN
              </span>
              <span className="ck">
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#g614b95e7d4" />
                </svg>
              </span>
            </button>
          </li>
          <li>
            <button
              className="mi"
              type="button"
              role="checkbox"
              aria-checked="false"
              style={{ minHeight: "44px" }}
            >
              <span className="av">
                <i style={{ "--h": "var(--hue-1)" } as CSSProperties}>
                  <svg viewBox="0 0 40 40" aria-hidden="true">
                    <use href="/artwork.svg#g843f3160f8" />
                  </svg>
                </i>
              </span>
              <span className="grow t">Haruto</span>
              <span className="lang" data-l="JA">
                JA
              </span>
              <span className="ck">
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#g614b95e7d4" />
                </svg>
              </span>
            </button>
          </li>
          <li>
            <button
              className="mi"
              type="button"
              role="checkbox"
              aria-checked="false"
              style={{ minHeight: "44px" }}
            >
              <span className="av">
                <i style={{ "--h": "var(--hue-2)" } as CSSProperties}>
                  <svg viewBox="0 0 40 40" aria-hidden="true">
                    <use href="/artwork.svg#g1d0dc15627" />
                  </svg>
                </i>
              </span>
              <span className="grow t">Kenji</span>
              <span className="lang" data-l="JA">
                JA
              </span>
              <span className="ck">
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#g614b95e7d4" />
                </svg>
              </span>
            </button>
          </li>
        </ul>
        <button className="btn pri blk" type="button">
          3명과 대화 만들기
        </button>
      </div>
      <Agent />
    </>
  );
}
