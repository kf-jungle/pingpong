import { useDemo, update } from "../../app/store";
import type { CSSProperties } from "react";
import { Agent } from "../agent/Agent";
import { MiniBar } from "../call/Controls";
import { PartyAccountTools } from "../../shared/layouts";
import { ServerSidebar } from "../workspace/ServerSidebar";
export function ChannelStageScreen() {
  const { stageRequest, stageDecision, rooms, preview } = useDemo();
  const stage = rooms.find((r) => r.id === preview && r.stage);
  const allowed = stageDecision === "accepted";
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
                    <use href="/artwork.svg#gefb3c4897a" />
                  </svg>
                  <h1>{stage?.name ?? "주간 작전 회의"}</h1>
                  <span className="mut t">
                    발언자 {allowed ? 4 : 3}명, 듣는 사람 {allowed ? 4 : 5}명
                  </span>
                </div>
                <div className="ph-x">
                  <button
                    className="btn"
                    type="button"
                    aria-pressed={stageRequest}
                    onClick={(e) => {
                      e.stopPropagation();
                      update({ stageRequest: !stageRequest });
                    }}
                  >
                    <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                      <use href="/artwork.svg#g9ee80e97ac" />
                    </svg>
                    {stageRequest ? "발언 요청 취소" : "발언 요청"}
                  </button>
                  <button
                    className="ib"
                    type="button"
                    aria-label="참여자"
                    data-go="members"
                  >
                    <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                      <use href="/artwork.svg#ga96d0c3a68" />
                    </svg>
                  </button>
                </div>
                <PartyAccountTools />
              </header>
              <MiniBar />
              <div className="pg-b">
                <div className="pre stg">
                  <div>
                    <p className="mut">지금 이야기하는 주제</p>
                    <h2>토요일 친선전 역할 정하기</h2>
                  </div>
                  <p className="mut gh2">발언자 {allowed ? 4 : 3}</p>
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
                          <span className="now say">진행, 말하는 중</span>
                        </div>
                      </li>
                      <li
                        className=""
                        style={{ "--pc": "var(--hue-5)" } as CSSProperties}
                      >
                        <span className="av">
                          <i style={{ "--h": "var(--hue-5)" } as CSSProperties}>
                            <svg viewBox="0 0 40 40" aria-hidden="true">
                              <use href="/artwork.svg#g45b96cb08a" />
                            </svg>
                          </i>
                        </span>
                        <div className="nt">
                          <span className="who">
                            <b>민재</b>
                            <span className="lang" data-l="KO">
                              KO
                            </span>
                          </span>
                          <span className="now">발언자</span>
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
                          <span className="now">발언자</span>
                        </div>
                      </li>
                      {allowed && (
                        <li style={{ "--pc": "var(--hue-2)" } as CSSProperties}>
                          <span className="av">
                            <i
                              style={{ "--h": "var(--hue-2)" } as CSSProperties}
                            >
                              <svg viewBox="0 0 40 40" aria-hidden>
                                <use href="/artwork.svg#g1d0dc15627" />
                              </svg>
                            </i>
                          </span>
                          <div className="nt">
                            <b>Kenji</b>
                            <span className="now">발언자</span>
                          </div>
                        </li>
                      )}
                    </ul>
                  </div>
                  <div className="lst">
                    <p className="mut">듣는 사람 {allowed ? 4 : 5}</p>
                    <div className="rw">
                      <span className="rw">
                        <span className="av a40">
                          <i style={{ "--h": "var(--hue-3)" } as CSSProperties}>
                            <svg viewBox="0 0 40 40" aria-hidden="true">
                              <use href="/artwork.svg#g34ac75384b" />
                            </svg>
                          </i>
                        </span>
                        <span className="who">
                          <b>Alex</b>
                          <span className="lang" data-l="EN">
                            EN
                          </span>
                        </span>
                      </span>
                      <span className="rw">
                        <span className="av a40">
                          <i style={{ "--h": "var(--hue-4)" } as CSSProperties}>
                            <svg viewBox="0 0 40 40" aria-hidden="true">
                              <use href="/artwork.svg#ge2fe449171" />
                            </svg>
                          </i>
                        </span>
                        <span className="who">
                          <b>
                            <span lang="zh">小雨</span>
                          </b>
                          <span className="lang" data-l="ZH">
                            ZH
                          </span>
                        </span>
                      </span>
                      <span className="rw">
                        <span className="av a40">
                          <i style={{ "--h": "var(--hue-1)" } as CSSProperties}>
                            <svg viewBox="0 0 40 40" aria-hidden="true">
                              <use href="/artwork.svg#g843f3160f8" />
                            </svg>
                          </i>
                        </span>
                        <span className="who">
                          <b>Haruto</b>
                          <span className="lang" data-l="JA">
                            JA
                          </span>
                        </span>
                      </span>
                      {!allowed && (
                        <span className="rw">
                          <span className="av a40">
                            <i
                              style={{ "--h": "var(--hue-2)" } as CSSProperties}
                            >
                              <svg viewBox="0 0 40 40" aria-hidden="true">
                                <use href="/artwork.svg#g1d0dc15627" />
                              </svg>
                            </i>
                          </span>
                          <span className="who">
                            <b>Kenji</b>
                            <span className="lang" data-l="JA">
                              JA
                            </span>
                          </span>
                        </span>
                      )}
                      <span className="rw">
                        <span className="av a40">
                          <i style={{ "--h": "var(--hue-0)" } as CSSProperties}>
                            <svg viewBox="0 0 40 40" aria-hidden="true">
                              <use href="/artwork.svg#g41c20931cc" />
                            </svg>
                          </i>
                        </span>
                        <span className="who">
                          <b>도윤</b>
                          <span className="lang" data-l="KO">
                            KO
                          </span>
                        </span>
                      </span>
                    </div>
                    {stageDecision === "pending" ? (
                      <p className="rw">
                        <svg
                          className="ic"
                          viewBox="0 0 24 24"
                          aria-hidden="true"
                        >
                          <use href="/artwork.svg#g9ee80e97ac" />
                        </svg>
                        <span>Kenji님이 발언을 요청했습니다</span>
                        <button
                          className="btn pri"
                          type="button"
                          onClick={() => update({ stageDecision: "accepted" })}
                        >
                          발언 허용
                        </button>
                        <button
                          className="btn qui"
                          type="button"
                          onClick={() => update({ stageDecision: "dismissed" })}
                        >
                          넘기기
                        </button>
                      </p>
                    ) : (
                      <p role="status">
                        {allowed
                          ? "Kenji님의 발언을 허용했어요."
                          : "발언 요청을 넘겼어요."}
                      </p>
                    )}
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
