import type { CSSProperties } from "react";
import { MiniBar } from "../../features/call/Controls";
import { PartyPageHeader } from "./party";
import { ServerSidebar } from "../../features/workspace/ServerSidebar";
export function ErrorsLayout() {
  return (
    <>
      <div
        className="gd"
        style={{
          gridTemplateColumns: "272px minmax(0px, 1fr)",
          gridTemplateRows: "minmax(0px, 1fr)",
          gridTemplateAreas: '"s m"',
        }}
        inert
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
              <PartyPageHeader />
              <MiniBar />
              <div className="pg-b">
                <div className="pre">
                  <div>
                    <h2>한 자리 남았습니다</h2>
                    <p className="mut">
                      한국어, 영어, 일본어로 이야기하고 있습니다
                    </p>
                  </div>
                  <div className="pre-p">
                    <ul className="x-tiles row">
                      <li
                        className="say"
                        style={{ "--pc": "var(--hue-2)" } as CSSProperties}
                      >
                        <span className="av">
                          <i style={{ "--h": "var(--hue-2)" } as CSSProperties}>
                            <svg viewBox="0 0 40 40" aria-hidden="true">
                              <use href="/artwork.svg#g2738321280" />
                            </svg>
                          </i>
                        </span>
                        <div className="nt">
                          <span className="who">
                            <b>서아</b>
                            <span className="lang" data-l="KO">
                              KO
                            </span>
                          </span>
                          <span className="now say">말하는 중</span>
                        </div>
                      </li>
                      <li
                        className=""
                        style={{ "--pc": "var(--hue-5)" } as CSSProperties}
                      >
                        <span className="av">
                          <i style={{ "--h": "var(--hue-5)" } as CSSProperties}>
                            <svg viewBox="0 0 40 40" aria-hidden="true">
                              <use href="/artwork.svg#g6df2d0b1a3" />
                            </svg>
                          </i>
                        </span>
                        <div className="nt">
                          <span className="who">
                            <b>Mia</b>
                            <span className="lang" data-l="EN">
                              EN
                            </span>
                          </span>
                        </div>
                      </li>
                      <li
                        className=""
                        style={{ "--pc": "var(--hue-2)" } as CSSProperties}
                      >
                        <span className="av">
                          <i style={{ "--h": "var(--hue-2)" } as CSSProperties}>
                            <svg viewBox="0 0 40 40" aria-hidden="true">
                              <use href="/artwork.svg#g1d0dc15627" />
                            </svg>
                          </i>
                        </span>
                        <div className="nt">
                          <span role="img" aria-label="마이크 꺼짐">
                            <svg
                              className="ic"
                              viewBox="0 0 24 24"
                              aria-hidden="true"
                            >
                              <use href="/artwork.svg#g5f40274c30" />
                            </svg>
                          </span>
                          <span className="who">
                            <b>Kenji</b>
                            <span className="lang" data-l="JA">
                              JA
                            </span>
                          </span>
                        </div>
                      </li>
                    </ul>
                  </div>
                  <div className="rw">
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
                      음성방 입장
                    </button>
                  </div>
                  <p className="change-room-note">
                    들어가면 지금 통화(로비)에서 나갑니다
                  </p>
                  <p className="pp-note">
                    예외 상황 예시 · 입장할 때 접근 권한과 모집 상태를 다시
                    확인해요.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>
    </>
  );
}
