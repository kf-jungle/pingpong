import type { CSSProperties } from "react";
import { Agent } from "../agent/Agent";
import { MiniBar } from "../call/Controls";
import { ChannelPhX, PartyAccountTools } from "../../shared/layouts";
import { ServerSidebar } from "../workspace/ServerSidebar";
export function ChannelNoticeScreen() {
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
                <div className="ph-t">
                  <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                    <use href="/artwork.svg#g515dd9799d" />
                  </svg>
                  <h1>공지</h1>
                </div>
                <ChannelPhX />
                <PartyAccountTools />
              </header>
              <MiniBar />
              <div className="pg-b">
                <div className="tx">
                  <ul className="x-note card" data-fit="e">
                    <li>
                      <div className="mt">
                        <span className="av a32">
                          <i style={{ "--h": "var(--hue-2)" } as CSSProperties}>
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
                          <time>오늘 18:00</time>
                        </div>
                        <span className="tag1">새 공지</span>
                      </div>
                      <article>
                        <h2>토요일 친선전 참가 신청</h2>
                        <p>
                          {"상대는 "}
                          <span lang="zh">开黑小队</span>
                          {" 서버입니다. 금요일까지 잡담에 이름을 남겨 주세요."}
                        </p>
                        <div className="rw">
                          <div className="rx">
                            <button
                              type="button"
                              className="on"
                              aria-pressed="true"
                            >
                              {"🙋 "}
                              <span className="num">8</span>
                            </button>
                          </div>
                          <button
                            className="btn"
                            type="button"
                            data-go="chat-casual"
                          >
                            <svg
                              className="ic"
                              viewBox="0 0 24 24"
                              aria-hidden="true"
                            >
                              <use href="/artwork.svg#g9e880b3e49" />
                            </svg>
                            잡담으로 가기
                          </button>
                        </div>
                      </article>
                    </li>
                    <li>
                      <div className="mt">
                        <span className="av a32">
                          <i style={{ "--h": "var(--hue-5)" } as CSSProperties}>
                            <svg viewBox="0 0 40 40" aria-hidden="true">
                              <use href="/artwork.svg#g45b96cb08a" />
                            </svg>
                          </i>
                        </span>
                        <div>
                          <span className="who">
                            <b>민재</b>
                            <span className="lang" data-l="KO">
                              KO
                            </span>
                          </span>
                          <time>12월 18일</time>
                        </div>
                      </div>
                      <article>
                        <h2>용어집에 새 표현 6개를 넣었습니다</h2>
                        <p>
                          “개피”, “뚝배기”처럼 자주 잘못 번역되던 말입니다.
                          다르게 들리면 통화 화면에서 바로 고쳐 주세요.
                        </p>
                        <div className="rw">
                          <div className="rx">
                            <button
                              type="button"
                              className=""
                              aria-pressed="false"
                            >
                              {"🙏 "}
                              <span className="num">7</span>
                            </button>
                          </div>
                          <button className="btn" type="button" data-ui="terms">
                            <svg
                              className="ic"
                              viewBox="0 0 24 24"
                              aria-hidden="true"
                            >
                              <use href="/artwork.svg#g10dd00d9b1" />
                            </svg>
                            용어집 보기
                          </button>
                        </div>
                      </article>
                    </li>
                    <li>
                      <div className="mt">
                        <span className="av a32">
                          <i style={{ "--h": "var(--hue-2)" } as CSSProperties}>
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
                          <time>12월 12일</time>
                        </div>
                      </div>
                      <article>
                        <h2>이번 주 연습 안내</h2>
                        <p>
                          수요일과 금요일 21시에 로비에서 모입니다. 장소는
                          학교입니다.
                        </p>
                        <div className="rw">
                          <div className="rx">
                            <button
                              type="button"
                              className=""
                              aria-pressed="false"
                            >
                              {"👍 "}
                              <span className="num">12</span>
                            </button>
                            <button
                              type="button"
                              className="on"
                              aria-pressed="true"
                            >
                              {"✅ "}
                              <span className="num">9</span>
                            </button>
                          </div>
                        </div>
                      </article>
                    </li>
                  </ul>
                  <div className="wr ro">
                    <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                      <use href="/artwork.svg#g14e2f7fa17" />
                    </svg>
                    <span className="grow t">
                      이 채널에는 읽기 권한만 있습니다
                    </span>
                    <button className="btn" type="button">
                      <svg
                        className="ic"
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                      >
                        <use href="/artwork.svg#g9315e22435" />
                      </svg>
                      새 공지 알림 받기
                    </button>
                  </div>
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
