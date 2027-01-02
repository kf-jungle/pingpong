import { useState } from "react";
import { BanConfirmation } from "./BanConfirmation";
import type { CSSProperties } from "react";
import { Agent } from "../agent/Agent";
import { CallCorner } from "../call/Controls";
import { ChannelServerMenu, PartyAccountTools } from "../../shared/layouts";
export function BansScreen() {
  const [target, setTarget] = useState<string | null>(null);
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
                    <button type="button" className="se-i on" data-go="bans">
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
                  <h1>차단 목록</h1>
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
                  <div className="inp">
                    <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                      <use href="/artwork.svg#g9209ec9a2a" />
                    </svg>
                    <span className="grow t ph">이름이나 번호로 찾기</span>
                  </div>
                  <table className="tb">
                    <thead>
                      <tr>
                        <th>이름</th>
                        <th>사유</th>
                        <th>차단한 사람</th>
                        <th>날짜</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td>
                          <span className="row">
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
                            <b className="str">
                              <span lang="zh">林然</span>
                            </b>
                            <span className="mut sm num">#8046</span>
                          </span>
                        </td>
                        <td>스팸 링크 반복 게시</td>
                        <td>민재</td>
                        <td className="num mut">12월 22일</td>
                        <td style={{ textAlign: "right" }}>
                          <button
                            className="btn"
                            type="button"
                            onClick={() => setTarget("林然 #8046")}
                          >
                            차단 해제
                          </button>
                        </td>
                      </tr>
                      <tr>
                        <td>
                          <span className="row">
                            <span className="av">
                              <i
                                style={
                                  { "--h": "var(--hue-4)" } as CSSProperties
                                }
                              >
                                <svg viewBox="0 0 40 40" aria-hidden="true">
                                  <use href="/artwork.svg#g2738321280" />
                                </svg>
                              </i>
                            </span>
                            <b className="str">하람</b>
                            <span className="mut sm num">#6104</span>
                          </span>
                        </td>
                        <td>경고 뒤에도 괴롭힘 계속</td>
                        <td>서아</td>
                        <td className="num mut">12월 15일</td>
                        <td style={{ textAlign: "right" }}>
                          <button
                            className="btn"
                            type="button"
                            onClick={() => setTarget("하람 #6104")}
                          >
                            차단 해제
                          </button>
                        </td>
                      </tr>
                      <tr>
                        <td>
                          <span className="row">
                            <span className="av">
                              <i
                                style={
                                  { "--h": "var(--hue-3)" } as CSSProperties
                                }
                              >
                                <svg viewBox="0 0 40 40" aria-hidden="true">
                                  <use href="/artwork.svg#g98c963fe9c" />
                                </svg>
                              </i>
                            </span>
                            <b className="str">Bruno</b>
                            <span className="mut sm num">#5527</span>
                          </span>
                        </td>
                        <td>운영자 사칭</td>
                        <td>서아</td>
                        <td className="num mut">11월 30일</td>
                        <td style={{ textAlign: "right" }}>
                          <button
                            className="btn"
                            type="button"
                            onClick={() => setTarget("Bruno #5527")}
                          >
                            차단 해제
                          </button>
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>
      <Agent />
      {target && (
        <BanConfirmation
          action="unban"
          target={target}
          onCancel={() => setTarget(null)}
        />
      )}
    </>
  );
}
