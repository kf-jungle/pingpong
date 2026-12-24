import type { CSSProperties } from "react";
import { Agent } from "../agent/Agent";
import { CallCorner } from "../call/Controls";
import { ChannelServerMenu, PartyAccountTools } from "../../shared/layouts";
export function RolesScreen() {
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
                    <button type="button" className="se-i on" data-go="roles">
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
                  <h1>역할</h1>
                  <span className="grow" />
                  <button className="btn pri" type="button">
                    <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                      <use href="/artwork.svg#gf1600a2ef8" />
                    </svg>
                    역할 만들기
                  </button>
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
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "280px 1fr",
                      rowGap: "48px",
                      columnGap: "48px",
                    }}
                  >
                    <div>
                      <p className="hint" style={{ marginBottom: "8px" }}>
                        위에 있을수록 권한이 높습니다. 끌어서 순서를 바꿉니다.
                      </p>
                      <ul>
                        <li>
                          <button className="ch" type="button">
                            <svg
                              className="ic s"
                              viewBox="0 0 24 24"
                              aria-hidden="true"
                            >
                              <use href="/artwork.svg#g21d6d22b7e" />
                            </svg>
                            <span
                              className="dot"
                              style={{ "--h": "var(--hue-3)" } as CSSProperties}
                            />
                            <span
                              className="t grow"
                              style={{
                                flexGrow: "1",
                                flexShrink: "1",
                                flexBasis: "0%",
                              }}
                            >
                              소유자
                            </span>
                            <span className="xs num">1명</span>
                          </button>
                        </li>
                        <li>
                          <button className="ch" type="button">
                            <svg
                              className="ic s"
                              viewBox="0 0 24 24"
                              aria-hidden="true"
                            >
                              <use href="/artwork.svg#g2722ba36ad" />
                            </svg>
                            <span
                              className="dot"
                              style={{ "--h": "var(--hue-1)" } as CSSProperties}
                            />
                            <span
                              className="t grow"
                              style={{
                                flexGrow: "1",
                                flexShrink: "1",
                                flexBasis: "0%",
                              }}
                            >
                              관리자
                            </span>
                            <span className="xs num">2명</span>
                          </button>
                        </li>
                        <li>
                          <button className="ch on" type="button">
                            <svg
                              className="ic s"
                              viewBox="0 0 24 24"
                              aria-hidden="true"
                            >
                              <use href="/artwork.svg#g2722ba36ad" />
                            </svg>
                            <span
                              className="dot"
                              style={{ "--h": "var(--hue-0)" } as CSSProperties}
                            />
                            <span
                              className="t grow"
                              style={{
                                flexGrow: "1",
                                flexShrink: "1",
                                flexBasis: "0%",
                              }}
                            >
                              개발자
                            </span>
                            <span className="xs num">3명</span>
                          </button>
                        </li>
                        <li>
                          <button className="ch" type="button">
                            <svg
                              className="ic s"
                              viewBox="0 0 24 24"
                              aria-hidden="true"
                            >
                              <use href="/artwork.svg#g2722ba36ad" />
                            </svg>
                            <span
                              className="dot"
                              style={{ "--h": "var(--hue-4)" } as CSSProperties}
                            />
                            <span
                              className="t grow"
                              style={{
                                flexGrow: "1",
                                flexShrink: "1",
                                flexBasis: "0%",
                              }}
                            >
                              파티장
                            </span>
                            <span className="xs num">6명</span>
                          </button>
                        </li>
                        <li>
                          <button className="ch" type="button">
                            <svg
                              className="ic s"
                              viewBox="0 0 24 24"
                              aria-hidden="true"
                            >
                              <use href="/artwork.svg#g2722ba36ad" />
                            </svg>
                            <span
                              className="dot"
                              style={{ "--h": "var(--hue-5)" } as CSSProperties}
                            />
                            <span
                              className="t grow"
                              style={{
                                flexGrow: "1",
                                flexShrink: "1",
                                flexBasis: "0%",
                              }}
                            >
                              멤버
                            </span>
                            <span className="xs num">37명</span>
                          </button>
                        </li>
                      </ul>
                    </div>
                    <div className="col g16">
                      <div className="two">
                        <div className="fld">
                          <span className="lb">역할 이름</span>
                          <div className="inp foc">
                            <span className="grow t">개발자</span>
                          </div>
                        </div>
                        <div className="fld">
                          <span className="lb">이름 색</span>
                          <div
                            className="row"
                            style={{
                              minHeight: "calc(var(--hit) + 8px)",
                              rowGap: "8px",
                              columnGap: "8px",
                            }}
                            role="radiogroup"
                            aria-label="이름 색"
                          >
                            <button
                              type="button"
                              role="radio"
                              aria-checked="true"
                              aria-label="색 1"
                              style={{
                                width: "28px",
                                height: "28px",
                                borderTopLeftRadius: "50%",
                                borderTopRightRadius: "50%",
                                borderBottomRightRadius: "50%",
                                borderBottomLeftRadius: "50%",
                                boxShadow:
                                  "0 0 0 2px var(--bg-main),0 0 0 4px var(--text-strong)",
                              }}
                            />
                            <button
                              type="button"
                              role="radio"
                              aria-checked="false"
                              aria-label="색 2"
                              style={{
                                width: "28px",
                                height: "28px",
                                borderTopLeftRadius: "50%",
                                borderTopRightRadius: "50%",
                                borderBottomRightRadius: "50%",
                                borderBottomLeftRadius: "50%",
                              }}
                            />
                            <button
                              type="button"
                              role="radio"
                              aria-checked="false"
                              aria-label="색 3"
                              style={{
                                width: "28px",
                                height: "28px",
                                borderTopLeftRadius: "50%",
                                borderTopRightRadius: "50%",
                                borderBottomRightRadius: "50%",
                                borderBottomLeftRadius: "50%",
                              }}
                            />
                            <button
                              type="button"
                              role="radio"
                              aria-checked="false"
                              aria-label="색 4"
                              style={{
                                width: "28px",
                                height: "28px",
                                borderTopLeftRadius: "50%",
                                borderTopRightRadius: "50%",
                                borderBottomRightRadius: "50%",
                                borderBottomLeftRadius: "50%",
                              }}
                            />
                            <button
                              type="button"
                              role="radio"
                              aria-checked="false"
                              aria-label="색 5"
                              style={{
                                width: "28px",
                                height: "28px",
                                borderTopLeftRadius: "50%",
                                borderTopRightRadius: "50%",
                                borderBottomRightRadius: "50%",
                                borderBottomLeftRadius: "50%",
                              }}
                            />
                            <button
                              type="button"
                              role="radio"
                              aria-checked="false"
                              aria-label="색 6"
                              style={{
                                width: "28px",
                                height: "28px",
                                borderTopLeftRadius: "50%",
                                borderTopRightRadius: "50%",
                                borderBottomRightRadius: "50%",
                                borderBottomLeftRadius: "50%",
                              }}
                            />
                          </div>
                        </div>
                      </div>
                      <div>
                        <div className="set">
                          <div className="grow">
                            <p>서버 설정 바꾸기</p>
                            <p className="mut sm">이름, 아이콘, 채널 구성</p>
                          </div>
                          <button
                            className="sw"
                            type="button"
                            role="switch"
                            aria-checked="false"
                            aria-label="서버 설정 바꾸기"
                          />
                        </div>
                        <div className="set">
                          <div className="grow">
                            <p>메시지 관리</p>
                            <p className="mut sm">다른 사람의 글 삭제와 고정</p>
                          </div>
                          <button
                            className="sw"
                            type="button"
                            role="switch"
                            aria-checked="true"
                            aria-label="메시지 관리"
                          />
                        </div>
                        <div className="set">
                          <div className="grow">
                            <p>사용자 제재</p>
                            <p className="mut sm">타임아웃, 내보내기, 차단</p>
                          </div>
                          <button
                            className="sw"
                            type="button"
                            role="switch"
                            aria-checked="false"
                            aria-label="사용자 제재"
                          />
                        </div>
                        <div className="set">
                          <div className="grow">
                            <p>초대 링크 만들기</p>
                          </div>
                          <button
                            className="sw"
                            type="button"
                            role="switch"
                            aria-checked="true"
                            aria-label="초대 링크 만들기"
                          />
                        </div>
                        <div className="set">
                          <div className="grow">
                            <p>전용 채널만 보기</p>
                            <p className="mut sm">개발 로그 채널 외에는 숨김</p>
                          </div>
                          <button
                            className="sw"
                            type="button"
                            role="switch"
                            aria-checked="true"
                            aria-label="전용 채널만 보기"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
                <div className="se-sv">
                  <span className="grow t">저장하지 않은 변경이 있습니다.</span>
                  <button className="btn qui" type="button">
                    되돌리기
                  </button>
                  <button className="btn pri" type="button">
                    변경 저장
                  </button>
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
