import type { CSSProperties } from "react";
import { Agent } from "../agent/Agent";
import { CallCorner } from "../call/Controls";
import { ChannelServerMenu, PartyAccountTools } from "../../shared/layouts";
export function ReviewScreen() {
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
                    <button type="button" className="se-i on" data-go="review">
                      <span>신고 검토</span>
                    </button>
                    <button type="button" className="se-i" data-go="bans">
                      <span>차단 목록</span>
                    </button>
                    <button type="button" className="se-i" data-go="audit">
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
                  <h1>신고 검토</h1>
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
                  <div className="rvw">
                    <div>
                      <div className="seg">
                        <button
                          type="button"
                          className="on"
                          aria-pressed="true"
                        >
                          대기 4
                        </button>
                        <button type="button" className="" aria-pressed="false">
                          처리됨
                        </button>
                      </div>
                      <ul>
                        <li>
                          <button className="ch on" type="button">
                            <span className="av">
                              <i
                                style={
                                  { "--h": "var(--hue-1)" } as CSSProperties
                                }
                              >
                                <svg viewBox="0 0 40 40" aria-hidden="true">
                                  <use href="/artwork.svg#g33b5eabba4" />
                                </svg>
                              </i>
                            </span>
                            <span className="nm">
                              <b className="t">Zoe</b>
                              <span className="mut t">음성, 괴롭힘</span>
                            </span>
                            <span className="mut num end">21:14</span>
                          </button>
                        </li>
                        <li>
                          <button className="ch" type="button">
                            <span className="av">
                              <i
                                style={
                                  { "--h": "var(--hue-0)" } as CSSProperties
                                }
                              >
                                <svg viewBox="0 0 40 40" aria-hidden="true">
                                  <use href="/artwork.svg#g98c963fe9c" />
                                </svg>
                              </i>
                            </span>
                            <span className="nm">
                              <b className="t">
                                <span lang="zh">林然</span>
                              </b>
                              <span className="mut t">메시지, 스팸</span>
                            </span>
                            <span className="mut num end">20:55</span>
                          </button>
                        </li>
                        <li>
                          <button className="ch" type="button">
                            <span className="av">
                              <i
                                style={
                                  { "--h": "var(--hue-2)" } as CSSProperties
                                }
                              >
                                <svg viewBox="0 0 40 40" aria-hidden="true">
                                  <use href="/artwork.svg#g1d0dc15627" />
                                </svg>
                              </i>
                            </span>
                            <span className="nm">
                              <b className="t">Kenji</b>
                              <span className="mut t">
                                메시지, 의심스러운 링크
                              </span>
                            </span>
                            <span className="mut num end">19:32</span>
                          </button>
                        </li>
                        <li>
                          <button className="ch" type="button">
                            <span className="av">
                              <i
                                style={
                                  { "--h": "var(--hue-5)" } as CSSProperties
                                }
                              >
                                <svg viewBox="0 0 40 40" aria-hidden="true">
                                  <use href="/artwork.svg#g6df2d0b1a3" />
                                </svg>
                              </i>
                            </span>
                            <span className="nm">
                              <b className="t">Mia</b>
                              <span className="mut t">음성, 욕설</span>
                            </span>
                            <span className="mut num end">18:07</span>
                          </button>
                        </li>
                      </ul>
                    </div>
                    <div className="col">
                      <div className="row">
                        <span className="av a40">
                          <i style={{ "--h": "var(--hue-1)" } as CSSProperties}>
                            <svg viewBox="0 0 40 40" aria-hidden="true">
                              <use href="/artwork.svg#g33b5eabba4" />
                            </svg>
                          </i>
                        </span>
                        <div className="grow">
                          <h2>Zoe의 음성 발언</h2>
                          <p className="mut">
                            로비, 오늘 21:14:08. 자동 감지 1건, 신고 2건
                          </p>
                        </div>
                      </div>
                      <ul className="evd">
                        <li className="rev-message">
                          <span className="av a24">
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
                            <p className="rev-main">미안, 내가 늦었어</p>
                            <span className="ox rev-source" lang="ja">
                              ごめん、遅れた
                            </span>
                          </div>
                        </li>
                        <li className="on rev-message">
                          <span className="av a24">
                            <i
                              style={{ "--h": "var(--hue-1)" } as CSSProperties}
                            >
                              <svg viewBox="0 0 40 40" aria-hidden="true">
                                <use href="/artwork.svg#g33b5eabba4" />
                              </svg>
                            </i>
                          </span>
                          <div>
                            <span className="who">
                              <b>Zoe</b>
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
                            <p className="rev-main">
                              너 때문에 졌잖아, 다시는 오지 마
                            </p>
                            <span className="ox rev-source" lang="en">
                              We lost because of you, never come back
                            </span>
                          </div>
                        </li>
                        <li className="rev-message">
                          <span className="av a24">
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
                            <p className="rev-main">진정해, 다음 판 하자</p>
                            <span className="ox rev-source" lang="en">
                              Calm down, let's play the next one
                            </span>
                          </div>
                        </li>
                      </ul>
                      <p className="mut">
                        통역이 틀렸을 수 있으니 원문을 보고 판단하세요. Zoe는
                        12월 14일에 경고를 한 번 받았습니다.
                      </p>
                      <div>
                        <div className="set">
                          <div className="grow">
                            <p>타임아웃</p>
                            <p className="mut sm">
                              정한 시간 동안 글쓰기와 발언을 막습니다. 끝나면
                              저절로 풀립니다.
                            </p>
                          </div>
                          <button
                            className="btn pri"
                            type="button"
                            data-go="sanction"
                          >
                            <svg
                              className="ic"
                              viewBox="0 0 24 24"
                              aria-hidden="true"
                            >
                              <use href="/artwork.svg#g0577bdb8af" />
                            </svg>
                            시간 고르기
                          </button>
                        </div>
                        <div className="set">
                          <div className="grow">
                            <p>경고 보내기</p>
                            <p className="mut sm">
                              Zoe에게만 보이고 활동은 막지 않습니다.
                            </p>
                          </div>
                          <button className="btn" type="button">
                            경고 보내기
                          </button>
                        </div>
                        <div className="set">
                          <div className="grow">
                            <p>문제없음</p>
                            <p className="mut sm">
                              제재하지 않고 처리됨으로 옮깁니다.
                            </p>
                          </div>
                          <button className="btn qui" type="button">
                            문제없음으로 처리
                          </button>
                        </div>
                      </div>
                    </div>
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
