import { useDemo } from "../../app/store";
import { textRoom } from "./posts";
import type { CSSProperties } from "react";
import { Agent } from "../agent/Agent";
import { MiniBar } from "../call/Controls";
import { ChatTitle, Composer, Messages, ChatFeed } from "../chat/Conversation";
import { PartyAccountTools } from "../../shared/layouts";
import { ServerSidebar } from "../workspace/ServerSidebar";
export function ThreadScreen() {
  const { thread, server, channel, posts } = useDemo();
  const target = thread?.id ?? textRoom(server, channel) + "/row6";
  const standard = !thread || target === textRoom(server, "일반") + "/row6";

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
                <ChatTitle />
                <div className="ph-x">
                  <button
                    className="ib"
                    type="button"
                    aria-label="메시지 검색"
                    data-go="search"
                  >
                    <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                      <use href="/artwork.svg#g9209ec9a2a" />
                    </svg>
                  </button>
                  <button
                    className="ib"
                    type="button"
                    aria-label="알림 설정"
                    data-go="set-notify"
                  >
                    <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                      <use href="/artwork.svg#g9315e22435" />
                    </svg>
                  </button>
                  <button
                    className="ib"
                    type="button"
                    aria-label="멤버"
                    data-go="members"
                  >
                    <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                      <use href="/artwork.svg#ga96d0c3a68" />
                    </svg>
                  </button>
                  <button
                    className="ib"
                    type="button"
                    aria-label="서버 설정"
                    data-go="server-options"
                  >
                    <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                      <use href="/artwork.svg#ge05eefd2d6" />
                    </svg>
                  </button>
                </div>
                <PartyAccountTools />
              </header>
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
              <div className="pg-2 w4">
                <div className="pg-b">
                  <div className="tx">
                    <ChatFeed />
                    <Composer kind="text" />
                  </div>
                </div>
                <aside className="panel wide">
                  <header className="head">
                    <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                      <use href="/artwork.svg#g36d084761a" />
                    </svg>
                    <h2 className="grow">스레드</h2>
                    <button
                      className="ib"
                      type="button"
                      aria-label="스레드 닫기"
                      data-return=""
                      data-go={
                        thread?.room.startsWith("dm/")
                          ? "dm"
                          : channel === "잡담"
                            ? "chat-casual"
                            : "channel-text"
                      }
                    >
                      <svg
                        className="ic"
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                      >
                        <use href="/artwork.svg#ga233ce88ca" />
                      </svg>
                    </button>
                  </header>
                  <div className="thread-scroll">
                    {!standard && thread ? (
                      <div className="my-message">
                        <div>
                          <b>{thread.author}</b>
                          <p>{posts[target]?.edited ?? thread.text}</p>
                        </div>
                      </div>
                    ) : (
                      <ol className="chat">
                        <li className="rev-message">
                          <span className="av a36">
                            <i
                              style={{ "--h": "var(--hue-3)" } as CSSProperties}
                            >
                              <svg viewBox="0 0 40 40" aria-hidden="true">
                                <use href="/artwork.svg#g34ac75384b" />
                              </svg>
                            </i>
                          </span>
                          <div>
                            <span className="who">
                              <b>Alex</b>
                              <span className="lang" data-l="EN">
                                EN
                              </span>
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
                            </span>
                            <time>20:49</time>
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
                          </div>
                        </li>
                        <li className="day">답글 4개</li>
                        <li className="rev-message">
                          <span className="av a36">
                            <i
                              style={{ "--h": "var(--hue-1)" } as CSSProperties}
                            >
                              <svg viewBox="0 0 40 40" aria-hidden="true">
                                <use href="/artwork.svg#g843f3160f8" />
                              </svg>
                            </i>
                          </span>
                          <div>
                            <span className="who">
                              <b>Haruto</b>
                              <span className="lang" data-l="JA">
                                JA
                              </span>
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
                            </span>
                            <time>20:50</time>
                            <p className="rev-main">
                              옥상 좋은데 계단이 막히면 끝이에요
                            </p>
                            <span className="ox rev-source" lang="ja">
                              屋上いいけど、階段が塞がれたら終わり
                            </span>
                          </div>
                        </li>
                        <li className="">
                          <span className="av a36">
                            <i
                              style={{ "--h": "var(--hue-2)" } as CSSProperties}
                            >
                              <svg viewBox="0 0 40 40" aria-hidden="true">
                                <use href="/artwork.svg#g2738321280" />
                              </svg>
                            </i>
                          </span>
                          <div>
                            <span className="who">
                              <b>서아</b>
                              <span className="lang" data-l="KO">
                                KO
                              </span>
                            </span>
                            <time>20:51</time>
                            <p>그럼 연막 두 개 챙길게요</p>
                          </div>
                        </li>
                        <li className="rev-message">
                          <span className="av a36">
                            <i
                              style={{ "--h": "var(--hue-4)" } as CSSProperties}
                            >
                              <svg viewBox="0 0 40 40" aria-hidden="true">
                                <use href="/artwork.svg#ge2fe449171" />
                              </svg>
                            </i>
                          </span>
                          <div>
                            <span className="who">
                              <b>
                                <span lang="zh">小雨</span>
                              </b>
                              <span className="lang" data-l="ZH">
                                ZH
                              </span>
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
                            </span>
                            <time>20:52</time>
                            <p className="rev-main">저는 차 먼저 가져올게요</p>
                            <span className="ox rev-source" lang="zh">
                              我先去开车
                            </span>
                          </div>
                        </li>
                        <li className="">
                          <span className="av a36">
                            <i
                              style={{ "--h": "var(--hue-0)" } as CSSProperties}
                            >
                              <svg viewBox="0 0 40 40" aria-hidden="true">
                                <use href="/artwork.svg#g41c20931cc" />
                              </svg>
                            </i>
                          </span>
                          <div>
                            <span className="who">
                              <b>도윤</b>
                              <span className="lang" data-l="KO">
                                KO
                              </span>
                            </span>
                            <time>20:53</time>
                            <p>계단은 제가 볼게요</p>
                          </div>
                        </li>
                      </ol>
                    )}
                    <Messages room={"thread/" + target} />
                  </div>
                  <Composer kind="thread" />
                </aside>
              </div>
            </div>
          </div>
        </section>
      </div>
      <Agent />
    </>
  );
}
