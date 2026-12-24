import type { CSSProperties } from "react";
import { Agent } from "../agent/Agent";
import { CallAccountTools, CallSyLog } from "../../shared/layouts";
import { ServerSidebar } from "../workspace/ServerSidebar";
export function CallLeaveScreen() {
  return (
    <>
      <div className="ban">
        <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
          <use href="/artwork.svg#g63b0b293a8" />
        </svg>
        <span className="grow">
          로비에서 나왔습니다. 남은 3명은 계속 통화합니다. 마지막 사람이 나가면
          방과 임시 데이터가 지워집니다.
        </span>
      </div>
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
        <div
          className="rg mn t-m"
          style={{
            gridRowStart: "m",
            gridColumnStart: "m",
            gridRowEnd: "m",
            gridColumnEnd: "m",
          }}
        >
          <div
            className="gd"
            style={{
              gridTemplateColumns: "minmax(0px, 1fr)",
              gridTemplateRows: "76px 94px minmax(0px, 1fr) 86px",
              gridTemplateAreas: '"h" "p" "c" "k"',
            }}
          >
            <section
              className="rg t-m"
              data-k="hd.session"
              data-r="통화 헤더"
              style={{
                gridRowStart: "h",
                gridColumnStart: "h",
                gridRowEnd: "h",
                gridColumnEnd: "h",
              }}
            >
              <div className="in">
                <header className="sy-head">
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
                  <h1>로비</h1>
                  <span className="sy-total">
                    <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                      <use href="/artwork.svg#ga96d0c3a68" />
                    </svg>
                    1
                  </span>
                  <span className="sy-game">
                    <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                      <use href="/artwork.svg#ge5c7a0ac8a" />
                    </svg>
                    배틀그라운드 게임 중
                  </span>
                  <div className="pa-head-tools">
                    <CallAccountTools />
                  </div>
                </header>
              </div>
            </section>
            <section
              className="rg t-m"
              data-k="pp.members"
              data-r="참여자"
              style={{
                gridRowStart: "p",
                gridColumnStart: "p",
                gridRowEnd: "p",
                gridColumnEnd: "p",
              }}
            >
              <div className="in">
                <div
                  className="sy-people"
                  role="group"
                  aria-label="통화 참여자"
                >
                  <div className="quick-slot quick-guest" data-user="alex">
                    <button
                      type="button"
                      className="sy-person"
                      data-person="alex"
                      data-go="call-member"
                      data-gain="1"
                      data-playback="translated"
                      aria-description="Alex · English · 온라인"
                    >
                      <span className="av a40">
                        <i style={{ "--h": "var(--hue-3)" } as CSSProperties}>
                          <svg viewBox="0 0 40 40" aria-hidden="true">
                            <use href="/artwork.svg#g34ac75384b" />
                          </svg>
                        </i>
                      </span>
                      <span>
                        <b>Alex</b>
                        <span className="sy-sub">
                          <span>EN</span>통화 중
                        </span>
                      </span>
                      <svg
                        className="ic"
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                      >
                        <use href="/artwork.svg#g6a881dcd08" />
                      </svg>
                    </button>
                    <button
                      type="button"
                      className="quick-more"
                      aria-label="Alex 더 보기"
                      data-quick=""
                      aria-haspopup="menu"
                      aria-expanded="false"
                    >
                      <svg
                        className="ic"
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                      >
                        <use href="/artwork.svg#g8778fd626b" />
                      </svg>
                    </button>
                  </div>
                </div>
              </div>
            </section>
            <section
              className="rg t-m"
              data-k="cp.script"
              data-r="실시간 통역"
              style={{
                gridRowStart: "c",
                gridColumnStart: "c",
                gridRowEnd: "c",
                gridColumnEnd: "c",
              }}
            >
              <div className="in">
                <div className="rev-conversation">
                  <section className="sy-script">
                    <header>
                      <h2>실시간 통역</h2>
                      <span className="mut">종료</span>
                      <div className="sy-end">
                        <button type="button" data-go="set-translate">
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
                            <use href="/artwork.svg#gaf9882b168" />
                          </svg>
                          한국어
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
                            <use href="/artwork.svg#ge28539fde2" />
                          </svg>
                        </button>
                      </div>
                    </header>
                    <CallSyLog />
                  </section>
                </div>
              </div>
            </section>
            <section
              className="rg t-m"
              data-k="ct.controls"
              data-r="통화 제어"
              style={{
                gridRowStart: "k",
                gridColumnStart: "k",
                gridRowEnd: "k",
                gridColumnEnd: "k",
              }}
            >
              <div className="in">
                <footer className="sy-dock">
                  <span className="sy-connection">
                    <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                      <use href="/artwork.svg#g63b0b293a8" />
                    </svg>
                    통화 종료
                  </span>
                  <div className="sy-end">
                    <button
                      className="btn pri big"
                      type="button"
                      data-go="party-call"
                    >
                      <svg
                        className="ic"
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                      >
                        <use href="/artwork.svg#ga5f1e0326e" />
                      </svg>
                      다시 들어가기
                    </button>
                    <button
                      className="btn big"
                      type="button"
                      data-go="round-report"
                    >
                      <svg
                        className="ic"
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                      >
                        <use href="/artwork.svg#g0e891eb18e" />
                      </svg>
                      이번 판 통역
                    </button>
                  </div>
                </footer>
              </div>
            </section>
          </div>
        </div>
      </div>
      <Agent />
    </>
  );
}
