import type { CSSProperties } from "react";
import { Agent } from "../agent/Agent";
import { MiniBar } from "../call/Controls";
import { PartyAccountTools, PartyRegion } from "../../shared/layouts";
export function FriendRequestsScreen() {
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
        <PartyRegion />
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
                    <use href="/artwork.svg#ga96d0c3a68" />
                  </svg>
                  <h1>친구</h1>
                </div>
                <div className="tabs">
                  <button
                    type="button"
                    className=""
                    aria-pressed="false"
                    data-go="friends"
                  >
                    전체
                  </button>
                  <button
                    type="button"
                    className="on"
                    aria-pressed="true"
                    data-go="friend-requests"
                  >
                    받은 요청 2
                  </button>
                  <button
                    type="button"
                    className=""
                    aria-pressed="false"
                    data-go="set-privacy"
                  >
                    차단한 사람
                  </button>
                </div>
                <PartyAccountTools />
              </header>
              <MiniBar />
              <div className="pg-s">
                <div className="pad col frs">
                  <div className="adf">
                    <div className="fld">
                      <span className="lb">친구 추가</span>
                      <div className="row">
                        <div className="inp foc">
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
                            <use href="/artwork.svg#geaa34c8adf" />
                          </svg>
                          <span className="grow t">
                            Kenji<span className="mut">#3391</span>
                          </span>
                        </div>
                        <button className="btn pri" type="button">
                          요청 보내기
                        </button>
                      </div>
                      <span className="hint">
                        같은 이름이 있을 수 있어 이름 뒤 번호까지 적습니다.
                      </span>
                    </div>
                  </div>
                  <div>
                    <p className="cat">받은 요청 2</p>
                    <ul className="ls">
                      <li className="li">
                        <span className="av a40">
                          <i style={{ "--h": "var(--hue-0)" } as CSSProperties}>
                            <svg viewBox="0 0 40 40" aria-hidden="true">
                              <use href="/artwork.svg#g98c963fe9c" />
                            </svg>
                          </i>
                        </span>
                        <div className="grow">
                          <p className="t str">
                            <span lang="zh">林然</span>{" "}
                            <span className="mut num">#8046</span>
                          </p>
                          <p className="t sm mut">
                            어센트 연구소에서 만났습니다
                          </p>
                        </div>
                        <span className="lang" data-l="ZH">
                          ZH
                        </span>
                        <button
                          className="ib"
                          type="button"
                          aria-label="林然 요청 수락"
                        >
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
                            <use href="/artwork.svg#g614b95e7d4" />
                          </svg>
                        </button>
                        <button
                          className="ib"
                          type="button"
                          aria-label="林然 요청 거절"
                        >
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
                            <use href="/artwork.svg#ga233ce88ca" />
                          </svg>
                        </button>
                      </li>
                      <li className="li">
                        <span className="av a40">
                          <i style={{ "--h": "var(--hue-1)" } as CSSProperties}>
                            <svg viewBox="0 0 40 40" aria-hidden="true">
                              <use href="/artwork.svg#g33b5eabba4" />
                            </svg>
                          </i>
                        </span>
                        <div className="grow">
                          <p className="t str">
                            {"Zoe "}
                            <span className="mut num">#9034</span>
                          </p>
                          <p className="t sm mut">함께 아는 친구 3명</p>
                        </div>
                        <span className="lang" data-l="EN">
                          EN
                        </span>
                        <button
                          className="ib"
                          type="button"
                          aria-label="Zoe 요청 수락"
                        >
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
                            <use href="/artwork.svg#g614b95e7d4" />
                          </svg>
                        </button>
                        <button
                          className="ib"
                          type="button"
                          aria-label="Zoe 요청 거절"
                        >
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
                            <use href="/artwork.svg#ga233ce88ca" />
                          </svg>
                        </button>
                      </li>
                    </ul>
                  </div>
                  <div>
                    <p className="cat">보낸 요청 1</p>
                    <ul className="ls">
                      <li className="li">
                        <span className="av a40">
                          <i style={{ "--h": "var(--hue-3)" } as CSSProperties}>
                            <svg viewBox="0 0 40 40" aria-hidden="true">
                              <use href="/artwork.svg#g98c963fe9c" />
                            </svg>
                          </i>
                        </span>
                        <div className="grow">
                          <p className="t str">
                            {"Bruno "}
                            <span className="mut num">#5527</span>
                          </p>
                          <p className="t sm mut">아직 답이 없습니다</p>
                        </div>
                        <button
                          className="ib"
                          type="button"
                          aria-label="Bruno 요청 취소"
                        >
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
                            <use href="/artwork.svg#ga233ce88ca" />
                          </svg>
                        </button>
                      </li>
                    </ul>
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
