import { people, useDemo } from "../../app/store";
import { Translation, Post, PostActivity, MyText } from "./Post";
import type { CSSProperties } from "react";
import { Agent } from "../agent/Agent";
import { CallCorner, MiniBar } from "../call/Controls";
import { Composer, Messages } from "../chat/Conversation";
import {
  ChatServerMenu,
  ChatTools,
  ChatTools2,
  PartyAccountTools,
} from "../../shared/layouts";
export function DmScreen() {
  const peer = useDemo((s) => s.peer);
  const [name, lang] = people[peer];
  const room = "dm/" + peer;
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
                  className={peer === "alex" ? "ch1 dmr on" : "ch1 dmr"}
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
                <button type="button" className="ch1 dmr" data-go="dm-group">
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
                  className={peer === "haru" ? "ch1 dmr on" : "ch1 dmr"}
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
                    <use href="/artwork.svg#g18e7f1c5c7" />
                  </svg>
                  <h1>{name}</h1>
                  <span className="mut t">게임 중 · {lang}</span>
                </div>
                <div className="ph-x">
                  <button
                    className="sy-icon"
                    type="button"
                    data-pp="dm-video"
                    aria-label="영상 통화"
                    title="영상 통화"
                  >
                    <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                      <use href="/artwork.svg#g33bb1d2d5a" />
                    </svg>
                  </button>
                  <button className="btn" type="button" data-go="dm-call">
                    <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                      <use href="/artwork.svg#ga5f1e0326e" />
                    </svg>
                    통화하기
                  </button>
                  <button
                    className="ib"
                    type="button"
                    aria-label="화면 공유"
                    data-go="share-pick"
                  >
                    <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                      <use href="/artwork.svg#g2df816eedf" />
                    </svg>
                  </button>
                  <button
                    className="ib"
                    type="button"
                    aria-label="이 대화에서 검색"
                    data-go="search"
                  >
                    <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                      <use href="/artwork.svg#g9209ec9a2a" />
                    </svg>
                  </button>
                  <button
                    className="ib"
                    type="button"
                    aria-label="대화 정리"
                    aria-haspopup="menu"
                    data-dm-menu=""
                    data-quick=""
                  >
                    <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                      <use href="/artwork.svg#g8778fd626b" />
                    </svg>
                  </button>
                </div>
                <PartyAccountTools />
              </header>
              <MiniBar />
              <div className="pg-b">
                <div className="tx">
                  <div className="feed-scroll">
                    {peer === "alex" && (
                      <ul className="tx-list top sm" data-fit="s">
                        <li className="dy">어제</li>
                        <Post
                          room={room}
                          author="alex"
                          className="rev-message"
                          row="row2"
                        >
                          <span className="av a36">
                            <i
                              style={{ "--h": "var(--hue-3)" } as CSSProperties}
                            >
                              <svg viewBox="0 0 40 40" aria-hidden="true">
                                <use href="/artwork.svg#g34ac75384b" />
                              </svg>
                            </i>
                          </span>
                          <div className="mb">
                            <div className="hd1">
                              <span className="who">
                                <b>Alex</b>
                                <span className="lang" data-l="EN">
                                  EN
                                </span>
                              </span>
                              <time>22:10</time>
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
                            <Translation>
                              어제 판 진짜 아까웠다. 마지막 자기장만 아니었으면
                            </Translation>
                            <span className="ox rev-source" lang="en">
                              So close yesterday, if only the last zone was
                              different
                            </span>
                            <PostActivity />
                          </div>
                          <ChatTools2 />
                        </Post>
                        <Post room={room} author="me" className="" row="row3">
                          <span className="av a36">
                            <i
                              style={{ "--h": "var(--hue-0)" } as CSSProperties}
                            >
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
                              <time>22:12</time>
                            </div>
                            <MyText>
                              그러게, 다음엔 다리 말고 북쪽으로 돌자
                            </MyText>
                            <PostActivity />
                          </div>
                          <ChatTools />
                        </Post>
                        <li className="dy">오늘</li>
                        <Post
                          room={room}
                          author="alex"
                          className="rev-message"
                          row="row5"
                        >
                          <span className="av a36">
                            <i
                              style={{ "--h": "var(--hue-3)" } as CSSProperties}
                            >
                              <svg viewBox="0 0 40 40" aria-hidden="true">
                                <use href="/artwork.svg#g34ac75384b" />
                              </svg>
                            </i>
                          </span>
                          <div className="mb">
                            <div className="hd1">
                              <span className="who">
                                <b>Alex</b>
                                <span className="lang" data-l="EN">
                                  EN
                                </span>
                              </span>
                              <time>19:58</time>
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
                            <Translation>
                              연습장에서 찍은 거야. 반동 봐 줘
                            </Translation>
                            <span className="ox rev-source" lang="en">
                              Recorded this in the range, check my recoil
                            </span>
                            <span className="im">
                              <svg
                                className="art-s"
                                viewBox="0 0 1440 900"
                                preserveAspectRatio="xMidYMid slice"
                                aria-hidden="true"
                              >
                                <use href="/artwork.svg#g3acf1331a2" />
                              </svg>
                              <span className="pb1">
                                <svg
                                  className="ic"
                                  viewBox="0 0 24 24"
                                  aria-hidden="true"
                                >
                                  <use href="/artwork.svg#g67a5438663" />
                                </svg>
                              </span>
                            </span>
                            <PostActivity />
                          </div>
                          <ChatTools2 />
                        </Post>
                        <Post room={room} author="me" className="" row="row6">
                          <span className="av a36">
                            <i
                              style={{ "--h": "var(--hue-0)" } as CSSProperties}
                            >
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
                              <time>20:02</time>
                            </div>
                            <MyText>
                              두 번째 탄창부터 오른쪽으로 새네. 이 설정 써 봐
                            </MyText>
                            <div className="att">
                              <svg
                                className="ic"
                                viewBox="0 0 24 24"
                                aria-hidden="true"
                              >
                                <use href="/artwork.svg#g612146ffbd" />
                              </svg>
                              <div className="grow">
                                <p className="t str sm">감도설정_도윤.txt</p>
                                <p className="xs mut">2KB</p>
                              </div>
                              <button
                                className="ib"
                                type="button"
                                aria-label="내려받기"
                              >
                                <svg
                                  className="ic"
                                  viewBox="0 0 24 24"
                                  aria-hidden="true"
                                >
                                  <use href="/artwork.svg#g7302780785" />
                                </svg>
                              </button>
                            </div>
                            <PostActivity />
                          </div>
                          <ChatTools />
                        </Post>
                        <Post
                          room={room}
                          author="alex"
                          className="rev-message"
                          row="row7"
                        >
                          <span className="av a36">
                            <i
                              style={{ "--h": "var(--hue-3)" } as CSSProperties}
                            >
                              <svg viewBox="0 0 40 40" aria-hidden="true">
                                <use href="/artwork.svg#g34ac75384b" />
                              </svg>
                            </i>
                          </span>
                          <div className="mb">
                            <div className="hd1">
                              <span className="who">
                                <b>Alex</b>
                                <span className="lang" data-l="EN">
                                  EN
                                </span>
                              </span>
                              <time>20:03</time>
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
                            <Translation>
                              고마워. 오늘 9시에 접속해?
                            </Translation>
                            <span className="ox rev-source" lang="en">
                              Thanks. Are you on at 9 tonight?
                            </span>
                            <PostActivity />
                          </div>
                          <ChatTools2 />
                        </Post>
                      </ul>
                    )}
                    <Messages room={room} />
                  </div>
                  <Composer kind="dm" />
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
