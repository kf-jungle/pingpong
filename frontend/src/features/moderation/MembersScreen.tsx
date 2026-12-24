import type { CSSProperties } from "react";
import { Agent } from "../agent/Agent";
import { CallCorner } from "../call/Controls";
import { ChannelServerMenu, PartyAccountTools } from "../../shared/layouts";
export function MembersScreen() {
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
                    <button type="button" className="se-i on" data-go="members">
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
                  <h1>멤버</h1>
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
                  <p className="pp-note">
                    멤버 권한으로 보고 있어요. 관리자만 역할을 바꿀 수 있어요.
                  </p>
                  <div className="row g16">
                    <div className="inp">
                      <svg
                        className="ic"
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                      >
                        <use href="/artwork.svg#g9209ec9a2a" />
                      </svg>
                      <span className="grow t ph">이름이나 번호로 찾기</span>
                    </div>
                    <div
                      style={{
                        flexGrow: "0",
                        flexShrink: "0",
                        flexBasis: "auto",
                      }}
                    >
                      <div className="seg">
                        <button
                          type="button"
                          className="on"
                          aria-pressed="true"
                        >
                          전체 39
                        </button>
                        <button type="button" className="" aria-pressed="false">
                          관리자 2
                        </button>
                        <button type="button" className="" aria-pressed="false">
                          제한 중 1
                        </button>
                      </div>
                    </div>
                  </div>
                  <table className="tb">
                    <thead>
                      <tr>
                        <th>이름</th>
                        <th>언어</th>
                        <th>역할</th>
                        <th>들어온 날</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      <tr className="">
                        <td>
                          <span className="row">
                            <span className="av">
                              <i
                                style={
                                  { "--h": "var(--hue-2)" } as CSSProperties
                                }
                              >
                                <svg viewBox="0 0 40 40" aria-hidden="true">
                                  <use href="/artwork.svg#g2738321280" />
                                </svg>
                              </i>
                            </span>
                            <span className="t">
                              <b className="str">서아</b>{" "}
                              <span className="mut sm num">#1108</span>
                            </span>
                          </span>
                        </td>
                        <td>
                          <span className="lang" data-l="KO">
                            KO
                          </span>
                        </td>
                        <td>
                          <span className="row g16">
                            <span className="row g4 sm">
                              <span
                                className="dot"
                                style={
                                  { "--h": "var(--hue-3)" } as CSSProperties
                                }
                              />
                              소유자
                            </span>
                            <span className="row g4 sm">
                              <span
                                className="dot"
                                style={
                                  { "--h": "var(--hue-1)" } as CSSProperties
                                }
                              />
                              운영진
                            </span>
                          </span>
                        </td>
                        <td className="num mut sm">9월 2일</td>
                        <td style={{ textAlign: "right" }}>
                          <button
                            className="ib"
                            type="button"
                            aria-label="서아 관리"
                            data-pp="role:seo"
                          >
                            <svg
                              className="ic"
                              viewBox="0 0 24 24"
                              aria-hidden="true"
                            >
                              <use href="/artwork.svg#g8778fd626b" />
                            </svg>
                          </button>
                        </td>
                      </tr>
                      <tr className="">
                        <td>
                          <span className="row">
                            <span className="av">
                              <i
                                style={
                                  { "--h": "var(--hue-5)" } as CSSProperties
                                }
                              >
                                <svg viewBox="0 0 40 40" aria-hidden="true">
                                  <use href="/artwork.svg#g45b96cb08a" />
                                </svg>
                              </i>
                              <span className="st dnd" />
                            </span>
                            <span className="t">
                              <b className="str">민재</b>{" "}
                              <span className="mut sm num">#6672</span>
                            </span>
                          </span>
                        </td>
                        <td>
                          <span className="lang" data-l="KO">
                            KO
                          </span>
                        </td>
                        <td>
                          <span className="row g16">
                            <span className="row g4 sm">
                              <span
                                className="dot"
                                style={
                                  { "--h": "var(--hue-1)" } as CSSProperties
                                }
                              />
                              관리자
                            </span>
                            <span className="row g4 sm">
                              <span
                                className="dot"
                                style={
                                  { "--h": "var(--hue-0)" } as CSSProperties
                                }
                              />
                              개발자
                            </span>
                          </span>
                        </td>
                        <td className="num mut sm">9월 2일</td>
                        <td style={{ textAlign: "right" }}>
                          <button
                            className="ib"
                            type="button"
                            aria-label="민재 관리"
                            data-pp="role:min"
                          >
                            <svg
                              className="ic"
                              viewBox="0 0 24 24"
                              aria-hidden="true"
                            >
                              <use href="/artwork.svg#g8778fd626b" />
                            </svg>
                          </button>
                        </td>
                      </tr>
                      <tr className="on">
                        <td>
                          <span className="row">
                            <span className="av">
                              <i
                                style={
                                  { "--h": "var(--hue-3)" } as CSSProperties
                                }
                              >
                                <svg viewBox="0 0 40 40" aria-hidden="true">
                                  <use href="/artwork.svg#g34ac75384b" />
                                </svg>
                              </i>
                              <span className="st game" />
                            </span>
                            <span className="t">
                              <b className="str">Alex</b>{" "}
                              <span className="mut sm num">#0317</span>
                            </span>
                          </span>
                        </td>
                        <td>
                          <span className="lang" data-l="EN">
                            EN
                          </span>
                        </td>
                        <td>
                          <span className="row g16">
                            <span className="row g4 sm">
                              <span
                                className="dot"
                                style={
                                  { "--h": "var(--hue-3)" } as CSSProperties
                                }
                              />
                              파티장
                            </span>
                          </span>
                        </td>
                        <td className="num mut sm">10월 11일</td>
                        <td style={{ textAlign: "right" }}>
                          <button
                            className="ib on"
                            type="button"
                            aria-label="Alex 관리"
                            data-pp="role:alex"
                          >
                            <svg
                              className="ic"
                              viewBox="0 0 24 24"
                              aria-hidden="true"
                            >
                              <use href="/artwork.svg#g8778fd626b" />
                            </svg>
                          </button>
                        </td>
                      </tr>
                      <tr className="">
                        <td>
                          <span className="row">
                            <span className="av">
                              <i
                                style={
                                  { "--h": "var(--hue-1)" } as CSSProperties
                                }
                              >
                                <svg viewBox="0 0 40 40" aria-hidden="true">
                                  <use href="/artwork.svg#g843f3160f8" />
                                </svg>
                              </i>
                            </span>
                            <span className="t">
                              <b className="str">Haruto</b>{" "}
                              <span className="mut sm num">#7755</span>
                            </span>
                          </span>
                        </td>
                        <td>
                          <span className="lang" data-l="JA">
                            JA
                          </span>
                        </td>
                        <td>
                          <span className="row g16">
                            <span className="row g4 sm">
                              <span
                                className="dot"
                                style={
                                  { "--h": "var(--hue-5)" } as CSSProperties
                                }
                              />
                              멤버
                            </span>
                          </span>
                        </td>
                        <td className="num mut sm">10월 28일</td>
                        <td style={{ textAlign: "right" }}>
                          <button
                            className="ib"
                            type="button"
                            aria-label="Haruto 관리"
                            data-pp="role:haru"
                          >
                            <svg
                              className="ic"
                              viewBox="0 0 24 24"
                              aria-hidden="true"
                            >
                              <use href="/artwork.svg#g8778fd626b" />
                            </svg>
                          </button>
                        </td>
                      </tr>
                      <tr className="">
                        <td>
                          <span className="row">
                            <span className="av">
                              <i
                                style={
                                  { "--h": "var(--hue-4)" } as CSSProperties
                                }
                              >
                                <svg viewBox="0 0 40 40" aria-hidden="true">
                                  <use href="/artwork.svg#ge2fe449171" />
                                </svg>
                              </i>
                            </span>
                            <span className="t">
                              <b className="str">
                                <span lang="zh">小雨</span>
                              </b>{" "}
                              <span className="mut sm num">#2290</span>
                            </span>
                          </span>
                        </td>
                        <td>
                          <span className="lang" data-l="ZH">
                            ZH
                          </span>
                        </td>
                        <td>
                          <span className="row g16">
                            <span className="row g4 sm">
                              <span
                                className="dot"
                                style={
                                  { "--h": "var(--hue-3)" } as CSSProperties
                                }
                              />
                              파티장
                            </span>
                            <span className="row g4 sm">
                              <span
                                className="dot"
                                style={
                                  { "--h": "var(--hue-5)" } as CSSProperties
                                }
                              />
                              멤버
                            </span>
                          </span>
                        </td>
                        <td className="num mut sm">11월 3일</td>
                        <td style={{ textAlign: "right" }}>
                          <button
                            className="ib"
                            type="button"
                            aria-label="小雨 관리"
                            data-pp="role:yu"
                          >
                            <svg
                              className="ic"
                              viewBox="0 0 24 24"
                              aria-hidden="true"
                            >
                              <use href="/artwork.svg#g8778fd626b" />
                            </svg>
                          </button>
                        </td>
                      </tr>
                      <tr className="">
                        <td>
                          <span className="row">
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
                              <span className="st idle" />
                            </span>
                            <span className="t">
                              <b className="str">Mia</b>{" "}
                              <span className="mut sm num">#5120</span>
                            </span>
                          </span>
                        </td>
                        <td>
                          <span className="lang" data-l="EN">
                            EN
                          </span>
                        </td>
                        <td>
                          <span className="row g16">
                            <span className="row g4 sm">
                              <span
                                className="dot"
                                style={
                                  { "--h": "var(--hue-5)" } as CSSProperties
                                }
                              />
                              멤버
                            </span>
                          </span>
                        </td>
                        <td className="num mut sm">11월 19일</td>
                        <td style={{ textAlign: "right" }}>
                          <button
                            className="ib"
                            type="button"
                            aria-label="Mia 관리"
                            data-pp="role:mia"
                          >
                            <svg
                              className="ic"
                              viewBox="0 0 24 24"
                              aria-hidden="true"
                            >
                              <use href="/artwork.svg#g8778fd626b" />
                            </svg>
                          </button>
                        </td>
                      </tr>
                      <tr className="">
                        <td>
                          <span className="row">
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
                            <span className="t">
                              <b className="str">Kenji</b>{" "}
                              <span className="mut sm num">#3391</span>
                            </span>
                          </span>
                        </td>
                        <td>
                          <span className="lang" data-l="JA">
                            JA
                          </span>
                        </td>
                        <td>
                          <span className="row g16">
                            <span className="row g4 sm">
                              <span
                                className="dot"
                                style={
                                  { "--h": "var(--hue-5)" } as CSSProperties
                                }
                              />
                              멤버
                            </span>
                          </span>
                        </td>
                        <td className="num mut sm">12월 1일</td>
                        <td style={{ textAlign: "right" }}>
                          <button
                            className="ib"
                            type="button"
                            aria-label="Kenji 관리"
                            data-pp="role:ken"
                          >
                            <svg
                              className="ic"
                              viewBox="0 0 24 24"
                              aria-hidden="true"
                            >
                              <use href="/artwork.svg#g8778fd626b" />
                            </svg>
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
    </>
  );
}
