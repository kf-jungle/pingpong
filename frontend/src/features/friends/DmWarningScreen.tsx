import type { CSSProperties } from "react";
import { Agent } from "../agent/Agent";
import { CallCorner, MiniBar } from "../call/Controls";
import {
  ChatServerMenu,
  ChatTools2,
  PartyAccountTools,
} from "../../shared/layouts";
export function DmWarningScreen() {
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
                <button
                  type="button"
                  className="ch1 dmr on"
                  data-go="dm-warning"
                >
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
                  <h1>PUBG_Event_KR</h1>
                  <span className="mut t">친구가 아닌 사용자</span>
                </div>
                <div className="ph-x">
                  <button
                    className="ib"
                    type="button"
                    aria-label="신고"
                    data-go="report"
                  >
                    <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                      <use href="/artwork.svg#g4efcf3a38c" />
                    </svg>
                  </button>
                </div>
                <PartyAccountTools />
              </header>
              <MiniBar />
              <div className="ban red">
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#gf285e2f79d" />
                </svg>
                <span className="grow">
                  운영자를 사칭한 메시지일 수 있습니다. 링크를 열거나 계정
                  정보를 보내지 마세요.
                </span>
                <button className="btn" type="button" data-go="set-privacy">
                  차단
                </button>
                <button className="btn" type="button" data-go="report">
                  신고
                </button>
              </div>
              <div className="pg-b">
                <div className="tx">
                  <ul className="tx-list top" data-fit="s">
                    <li
                      data-sender="ev"
                      className="rev-message"
                      data-post-key="row0"
                    >
                      <span className="av a36">
                        <i style={{ "--h": "var(--hue-3)" } as CSSProperties}>
                          <svg viewBox="0 0 40 40" aria-hidden="true">
                            <use href="/artwork.svg#ga4db0d41ca" />
                          </svg>
                        </i>
                      </span>
                      <div className="mb">
                        <div className="hd1">
                          <span className="who">
                            <b>PUBG_Event_KR</b>
                            <span className="lang" data-l="EN">
                              EN
                            </span>
                          </span>
                          <time>20:15</time>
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
                        <p className="rev-main">
                          축하합니다! 스킨 상자에 당첨됐습니다. 아래에서 계정을
                          확인하세요.
                        </p>
                        <span className="ox rev-source" lang="en">
                          Congratulations! You won a skin crate. Verify your
                          account below.
                        </span>
                        <span className="att">
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
                            <use href="/artwork.svg#g84bed30459" />
                          </svg>
                          <span className="grow t mut">링크를 숨겼습니다</span>
                          <button className="btn qui" type="button">
                            주소 보기
                          </button>
                        </span>
                        <span className="im hid">
                          <span className="col">
                            <svg
                              className="ic"
                              viewBox="0 0 24 24"
                              aria-hidden="true"
                            >
                              <use href="/artwork.svg#gcd265800cf" />
                            </svg>
                            민감한 이미지로 보여 가렸습니다
                            <button className="btn" type="button">
                              그래도 보기
                            </button>
                          </span>
                        </span>
                        <div className="pa-post-state" />
                      </div>
                      <ChatTools2 />
                    </li>
                  </ul>
                  <div className="wr ro">
                    <span className="grow t">
                      답장하면 상대가 내 상태를 볼 수 있습니다
                    </span>
                    <button className="btn" type="button">
                      대화 요청 수락
                    </button>
                    <button className="btn qui" type="button">
                      무시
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
