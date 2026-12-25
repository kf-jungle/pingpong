import type { CSSProperties } from "react";
import { Agent } from "../agent/Agent";
import { CallCorner } from "../call/Controls";
import { ChannelServerMenu, PartyAccountTools } from "../../shared/layouts";
import { useDemo } from "../../app/store";
export function ChannelSettingsScreen() {
  const channel = useDemo((s) => s.settingsChannel);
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
                  <h1>{channel || "운영진"} 채널 권한</h1>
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
                  <div className="set">
                    <div className="grow">
                      <p>비공개 채널</p>
                      <p className="mut sm">
                        아래에 없는 사람은 초대 링크가 있어도 들어올 수
                        없습니다.
                      </p>
                    </div>
                    <button
                      className="sw"
                      type="button"
                      role="switch"
                      aria-checked="true"
                      aria-label="비공개 채널"
                    />
                  </div>
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "240px 1fr",
                      rowGap: "40px",
                      columnGap: "40px",
                    }}
                  >
                    <div>
                      <div className="row" style={{ marginBottom: "8px" }}>
                        <p className="h2 grow">역할과 멤버</p>
                        <button className="ib" type="button" aria-label="추가">
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
                            <use href="/artwork.svg#gf1600a2ef8" />
                          </svg>
                        </button>
                      </div>
                      <ul>
                        <li>
                          <button className="ch on" type="button">
                            <span
                              className="dot"
                              style={{ "--h": "var(--hue-1)" } as CSSProperties}
                            />
                            <span className="t">운영진</span>
                          </button>
                        </li>
                        <li>
                          <button className="ch" type="button">
                            <span
                              className="dot"
                              style={{ "--h": "var(--hue-0)" } as CSSProperties}
                            />
                            <span className="t">개발자</span>
                          </button>
                        </li>
                        <li>
                          <button className="ch" type="button">
                            <span
                              className="dot"
                              style={{ "--h": "var(--hue-5)" } as CSSProperties}
                            />
                            <span className="t">모두</span>
                          </button>
                        </li>
                        <li>
                          <button className="ch" type="button">
                            <span className="av a20">
                              <i
                                style={
                                  { "--h": "var(--hue-5)" } as CSSProperties
                                }
                              >
                                <svg viewBox="0 0 40 40" aria-hidden="true">
                                  <use href="/artwork.svg#g45b96cb08a" />
                                </svg>
                              </i>
                            </span>
                            <span className="t">민재</span>
                          </button>
                        </li>
                      </ul>
                    </div>
                    <div>
                      <p className="h2">운영진이 할 수 있는 일</p>
                      <div className="set" style={{ minHeight: "52px" }}>
                        <div className="grow">
                          <p>채널 읽기</p>
                        </div>
                        <div className="seg">
                          <button
                            type="button"
                            className=""
                            aria-pressed="false"
                          >
                            막기
                          </button>
                          <button
                            type="button"
                            className=""
                            aria-pressed="false"
                          >
                            기본값
                          </button>
                          <button
                            type="button"
                            className="on"
                            aria-pressed="true"
                          >
                            허용
                          </button>
                        </div>
                      </div>
                      <div className="set" style={{ minHeight: "52px" }}>
                        <div className="grow">
                          <p>메시지 쓰기</p>
                        </div>
                        <div className="seg">
                          <button
                            type="button"
                            className=""
                            aria-pressed="false"
                          >
                            막기
                          </button>
                          <button
                            type="button"
                            className=""
                            aria-pressed="false"
                          >
                            기본값
                          </button>
                          <button
                            type="button"
                            className="on"
                            aria-pressed="true"
                          >
                            허용
                          </button>
                        </div>
                      </div>
                      <div className="set" style={{ minHeight: "52px" }}>
                        <div className="grow">
                          <p>음성 채널 접속</p>
                        </div>
                        <div className="seg">
                          <button
                            type="button"
                            className=""
                            aria-pressed="false"
                          >
                            막기
                          </button>
                          <button
                            type="button"
                            className="on"
                            aria-pressed="true"
                          >
                            기본값
                          </button>
                          <button
                            type="button"
                            className=""
                            aria-pressed="false"
                          >
                            허용
                          </button>
                        </div>
                      </div>
                      <div className="set" style={{ minHeight: "52px" }}>
                        <div className="grow">
                          <p>발언</p>
                        </div>
                        <div className="seg">
                          <button
                            type="button"
                            className=""
                            aria-pressed="false"
                          >
                            막기
                          </button>
                          <button
                            type="button"
                            className="on"
                            aria-pressed="true"
                          >
                            기본값
                          </button>
                          <button
                            type="button"
                            className=""
                            aria-pressed="false"
                          >
                            허용
                          </button>
                        </div>
                      </div>
                      <div className="set" style={{ minHeight: "52px" }}>
                        <div className="grow">
                          <p>메시지 관리</p>
                        </div>
                        <div className="seg">
                          <button
                            type="button"
                            className="on"
                            aria-pressed="true"
                          >
                            막기
                          </button>
                          <button
                            type="button"
                            className=""
                            aria-pressed="false"
                          >
                            기본값
                          </button>
                          <button
                            type="button"
                            className=""
                            aria-pressed="false"
                          >
                            허용
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                  <div className="set far">
                    <div className="grow">
                      <p>채널 삭제</p>
                      <p className="mut">
                        메시지와 파일이 함께 지워지고 되돌릴 수 없습니다. 다음
                        화면에서 한 번 더 확인합니다.
                      </p>
                    </div>
                    <button
                      className="btn qui dg"
                      type="button"
                      data-go="channel-delete"
                    >
                      <svg
                        className="ic"
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                      >
                        <use href="/artwork.svg#gf9001af100" />
                      </svg>
                      채널 삭제
                    </button>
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
