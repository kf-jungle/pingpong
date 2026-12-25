import type { CSSProperties } from "react";
import { Agent } from "../agent/Agent";
import { CallCorner } from "../call/Controls";
import { ChannelServerMenu, PartyAccountTools } from "../../shared/layouts";
export function AuditScreen() {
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
          data-k="st.hub"
          data-r="설정 목록"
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
                  aria-label="서버 전환, 배틀그라운드"
                >
                  <img className="sy-mark" src="/pingpong.svg" alt="PingPong" />
                  <b className="t">배틀그라운드</b>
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
              <ChannelServerMenu />
              <div className="sy-tree sy-settings-nav">
                <div className="se se-side">
                  <nav aria-label="설정">
                    <button type="button" className="hsr">
                      <svg
                        className="ic"
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                      >
                        <use href="/artwork.svg#g9209ec9a2a" />
                      </svg>
                      <span>설정 찾기</span>
                    </button>
                    <p className="gh">새벽 배그단</p>
                    <button
                      type="button"
                      className="se-i"
                      data-go="server-options"
                    >
                      <span>서버 설정</span>
                    </button>
                    <button type="button" className="se-i" data-go="members">
                      <span>멤버</span>
                    </button>
                    <button type="button" className="se-i" data-go="roles">
                      <span>역할</span>
                    </button>
                    <button
                      type="button"
                      className="se-i"
                      data-go="server-invites"
                    >
                      <span>초대 링크</span>
                    </button>
                    <button type="button" className="se-i" data-go="glossary">
                      <span>용어집</span>
                    </button>
                    <p className="gh">안전</p>
                    <button type="button" className="se-i" data-go="automod">
                      <span>자동 관리</span>
                    </button>
                    <button type="button" className="se-i" data-go="review">
                      <span>신고 검토</span>
                    </button>
                    <button type="button" className="se-i" data-go="bans">
                      <span>차단 목록</span>
                    </button>
                    <button type="button" className="se-i on" data-go="audit">
                      <span>감사 로그</span>
                    </button>
                  </nav>
                </div>
              </div>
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
            <div className="se se-one">
              <div className="se-m wide">
                <header className="se-h sy-page-head">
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
                  <h1>감사 로그</h1>
                  <span className="grow" />
                  <span className="esc">
                    <button
                      className="ib"
                      type="button"
                      aria-label="서버 설정 닫기"
                      data-return=""
                      data-go="channel-text"
                    >
                      <svg
                        className="ic"
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                      >
                        <use href="/artwork.svg#ga233ce88ca" />
                      </svg>
                    </button>
                    <span aria-hidden="true">ESC</span>
                  </span>
                  <PartyAccountTools />
                </header>
                <div className="se-b">
                  <div className="row g16">
                    <div style={{ width: "200px" }}>
                      <div className="inp">
                        <span className="grow t">운영자: 모두</span>
                        <svg
                          className="ic"
                          viewBox="0 0 24 24"
                          aria-hidden="true"
                        >
                          <use href="/artwork.svg#ge28539fde2" />
                        </svg>
                      </div>
                    </div>
                    <div style={{ width: "200px" }}>
                      <div className="inp">
                        <span className="grow t">조치: 모두</span>
                        <svg
                          className="ic"
                          viewBox="0 0 24 24"
                          aria-hidden="true"
                        >
                          <use href="/artwork.svg#ge28539fde2" />
                        </svg>
                      </div>
                    </div>
                    <div style={{ width: "240px" }}>
                      <div className="inp">
                        <svg
                          className="ic"
                          viewBox="0 0 24 24"
                          aria-hidden="true"
                        >
                          <use href="/artwork.svg#g09ad41c986" />
                        </svg>
                        <span className="grow t">최근 30일</span>
                        <svg
                          className="ic"
                          viewBox="0 0 24 24"
                          aria-hidden="true"
                        >
                          <use href="/artwork.svg#ge28539fde2" />
                        </svg>
                      </div>
                    </div>
                  </div>
                  <ul className="log">
                    <li>
                      <details open>
                        <summary>
                          <span className="av a32">
                            <i
                              style={{ "--h": "var(--hue-2)" } as CSSProperties}
                            >
                              <svg viewBox="0 0 40 40" aria-hidden="true">
                                <use href="/artwork.svg#g2738321280" />
                              </svg>
                            </i>
                          </span>
                          <span className="grow">
                            <span className="t">
                              <b>서아</b>
                              {"님이 "}
                              <b>Zoe</b>님에게 타임아웃 1시간
                            </span>
                            <span className="mut num xs">12월 22일 21:20</span>
                          </span>
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
                            <use href="/artwork.svg#g8e38a84b91" />
                          </svg>
                        </summary>
                        <div>
                          <span className="mut">사유</span>
                          <span className="grow">
                            음성 채널에서 반복된 괴롭힘
                          </span>
                          <button className="btn qui" type="button">
                            타임아웃 풀기
                          </button>
                        </div>
                      </details>
                    </li>
                    <li>
                      <details>
                        <summary>
                          <span className="av a32">
                            <i
                              style={{ "--h": "var(--hue-5)" } as CSSProperties}
                            >
                              <svg viewBox="0 0 40 40" aria-hidden="true">
                                <use href="/artwork.svg#g45b96cb08a" />
                              </svg>
                            </i>
                          </span>
                          <span className="grow">
                            <span className="t">
                              <b>민재</b>
                              {"님이 "}
                              <b>
                                <span lang="zh">林然</span>
                              </b>
                              님의 메시지 4개 삭제
                            </span>
                            <span className="mut num xs">12월 22일 20:58</span>
                          </span>
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
                            <use href="/artwork.svg#g8e38a84b91" />
                          </svg>
                        </summary>
                        <div>
                          <span className="mut">사유</span>
                          <span className="grow">스팸 링크</span>
                        </div>
                      </details>
                    </li>
                    <li>
                      <details>
                        <summary>
                          <span className="av a32">
                            <i
                              style={{ "--h": "var(--hue-5)" } as CSSProperties}
                            >
                              <svg viewBox="0 0 40 40" aria-hidden="true">
                                <use href="/artwork.svg#g45b96cb08a" />
                              </svg>
                            </i>
                          </span>
                          <span className="grow">
                            <span className="t">
                              <b>민재</b>
                              {"님이 "}
                              <b>
                                <span lang="zh">林然</span>
                              </b>
                              님을 서버에서 차단
                            </span>
                            <span className="mut num xs">12월 22일 20:58</span>
                          </span>
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
                            <use href="/artwork.svg#g8e38a84b91" />
                          </svg>
                        </summary>
                        <div>
                          <span className="mut">사유</span>
                          <span className="grow">스팸 링크 반복 게시</span>
                          <button className="btn qui" type="button">
                            차단 풀기
                          </button>
                        </div>
                      </details>
                    </li>
                    <li>
                      <details>
                        <summary>
                          <span className="av a32">
                            <i
                              style={{ "--h": "var(--hue-2)" } as CSSProperties}
                            >
                              <svg viewBox="0 0 40 40" aria-hidden="true">
                                <use href="/artwork.svg#g2738321280" />
                              </svg>
                            </i>
                          </span>
                          <span className="grow">
                            <span className="t">
                              <b>서아</b>
                              {"님이 "}
                              <b>Mia</b>님의 차단 해제
                            </span>
                            <span className="mut num xs">12월 21일 23:02</span>
                          </span>
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
                            <use href="/artwork.svg#g8e38a84b91" />
                          </svg>
                        </summary>
                        <div>
                          <span className="mut">사유</span>
                          <span className="grow">잘못된 감지로 확인</span>
                        </div>
                      </details>
                    </li>
                    <li>
                      <details>
                        <summary>
                          <span className="av a32">
                            <i
                              style={{ "--h": "var(--hue-2)" } as CSSProperties}
                            >
                              <svg viewBox="0 0 40 40" aria-hidden="true">
                                <use href="/artwork.svg#g2738321280" />
                              </svg>
                            </i>
                          </span>
                          <span className="grow">
                            <span className="t">
                              <b>서아</b>
                              {"님이 "}
                              <b>Alex</b>님에게 역할 부여
                            </span>
                            <span className="mut num xs">12월 20일 19:40</span>
                          </span>
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
                            <use href="/artwork.svg#g8e38a84b91" />
                          </svg>
                        </summary>
                        <div>
                          <span className="mut">역할</span>
                          <span className="grow">파티장</span>
                          <button className="btn qui" type="button">
                            역할 빼기
                          </button>
                        </div>
                      </details>
                    </li>
                    <li>
                      <details>
                        <summary>
                          <span className="av a32">
                            <i
                              style={{ "--h": "var(--hue-5)" } as CSSProperties}
                            >
                              <svg viewBox="0 0 40 40" aria-hidden="true">
                                <use href="/artwork.svg#g45b96cb08a" />
                              </svg>
                            </i>
                          </span>
                          <span className="grow">
                            <span className="t">
                              <b>민재</b>
                              {"님이 "}
                              <b>Kenji</b>님을 서버에서 내보냄
                            </span>
                            <span className="mut num xs">12월 19일 22:15</span>
                          </span>
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
                            <use href="/artwork.svg#g8e38a84b91" />
                          </svg>
                        </summary>
                        <div>
                          <span className="mut">사유</span>
                          <span className="grow">모집 채널에 광고 게시</span>
                        </div>
                      </details>
                    </li>
                    <li>
                      <div className="sum">
                        <span className="av a32">
                          <i style={{ "--h": "var(--hue-5)" } as CSSProperties}>
                            <svg viewBox="0 0 40 40" aria-hidden="true">
                              <use href="/artwork.svg#g45b96cb08a" />
                            </svg>
                          </i>
                        </span>
                        <span className="grow">
                          <span className="t">
                            <b>민재</b>
                            {"님이 "}
                            <b>용어집</b>에 용어 6개 추가
                          </span>
                          <span className="mut num xs">12월 18일 18:03</span>
                        </span>
                      </div>
                    </li>
                  </ul>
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
