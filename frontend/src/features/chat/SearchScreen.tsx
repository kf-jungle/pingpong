import type { CSSProperties } from "react";
import { Agent } from "../agent/Agent";
import { MiniBar } from "../call/Controls";
import { ChatContent, PartyAccountTools } from "../../shared/layouts";
import { ServerSidebar } from "../workspace/ServerSidebar";
export function SearchScreen() {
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
                    <use href="/artwork.svg#ge3e0458a8d" />
                  </svg>
                  <h1 className="t" title="일반">
                    일반
                  </h1>
                </div>
                <div className="ph-x">
                  <button
                    className="ib on"
                    type="button"
                    aria-label="메시지 검색"
                    data-go="search"
                  >
                    <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                      <use href="/artwork.svg#g9209ec9a2a" />
                    </svg>
                  </button>
                  <button
                    className="ib"
                    type="button"
                    aria-label="알림 설정"
                    data-go="set-notify"
                  >
                    <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                      <use href="/artwork.svg#g9315e22435" />
                    </svg>
                  </button>
                  <button
                    className="ib"
                    type="button"
                    aria-label="멤버"
                    data-go="members"
                  >
                    <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                      <use href="/artwork.svg#ga96d0c3a68" />
                    </svg>
                  </button>
                  <button
                    className="ib"
                    type="button"
                    aria-label="서버 설정"
                    data-go="server-options"
                  >
                    <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                      <use href="/artwork.svg#ge05eefd2d6" />
                    </svg>
                  </button>
                </div>
                <PartyAccountTools />
              </header>
              <MiniBar />
              <button type="button" className="pinb">
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#gf834555f8c" />
                </svg>
                <span className="t">
                  <b>오늘 21:00 집합</b>, 로비 채널. 늦으면 여기에 남겨 주세요
                </span>
                <span className="mut">고정한 메시지 보기</span>
              </button>
              <div className="pg-2 w4">
                <ChatContent />
                <aside className="panel wide">
                  <header className="head">
                    <h2 className="grow">메시지 검색</h2>
                    <button
                      className="ib"
                      type="button"
                      aria-label="검색 닫기"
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
                  </header>
                  <div className="inp foc">
                    <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                      <use href="/artwork.svg#g9209ec9a2a" />
                    </svg>
                    <span className="grow t">학교</span>
                    <button
                      className="ib"
                      type="button"
                      aria-label="검색어 지우기"
                    >
                      <svg
                        className="ic"
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                      >
                        <use href="/artwork.svg#ga233ce88ca" />
                      </svg>
                    </button>
                  </div>
                  <div className="fs1">
                    <button className="btn" type="button">
                      <svg
                        className="ic"
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                      >
                        <use href="/artwork.svg#ge28539fde2" />
                      </svg>
                      작성자: 모두
                    </button>
                    <button className="btn" type="button">
                      <svg
                        className="ic"
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                      >
                        <use href="/artwork.svg#ge28539fde2" />
                      </svg>
                      채널: 전체
                    </button>
                    <button className="btn on" type="button">
                      <svg
                        className="ic"
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                      >
                        <use href="/artwork.svg#ga233ce88ca" />
                      </svg>
                      12월 1일부터
                    </button>
                  </div>
                  <p className="mut">찾은 메시지 4개, 새것부터</p>
                  <ul className="rsl">
                    <li className="on">
                      <button type="button">
                        <span className="rw mut">
                          <span>일반</span>
                          <span className="num end">오늘 20:49</span>
                        </span>
                        <span className="rs">
                          <span className="av a24">
                            <i
                              style={{ "--h": "var(--hue-3)" } as CSSProperties}
                            >
                              <svg viewBox="0 0 40 40" aria-hidden="true">
                                <use href="/artwork.svg#g34ac75384b" />
                              </svg>
                            </i>
                          </span>
                          <span>
                            <b>Alex</b>
                            <span>
                              <b className="at">학교</b>
                              {" 쪽 동선 그려 뒀어요"}
                            </span>
                          </span>
                        </span>
                        <span className="mut go1">지금 보는 메시지</span>
                      </button>
                    </li>
                    <li className="">
                      <button type="button">
                        <span className="rw mut">
                          <span>잡담</span>
                          <span className="num end">12월 19일 21:07</span>
                        </span>
                        <span className="rs">
                          <span className="av a24">
                            <i
                              style={{ "--h": "var(--hue-5)" } as CSSProperties}
                            >
                              <svg viewBox="0 0 40 40" aria-hidden="true">
                                <use href="/artwork.svg#g45b96cb08a" />
                              </svg>
                            </i>
                          </span>
                          <span>
                            <b>민재</b>
                            <span>
                              <b className="at">학교</b>
                              {" 말고 병원 쪽이 안전해요"}
                            </span>
                          </span>
                        </span>
                        <span className="mut go1">이 대화로 이동</span>
                      </button>
                    </li>
                    <li className="">
                      <button type="button">
                        <span className="rw mut">
                          <span>Alex와 나눈 대화</span>
                          <span className="num end">12월 17일 23:30</span>
                        </span>
                        <span className="rs">
                          <span className="av a24">
                            <i
                              style={{ "--h": "var(--hue-3)" } as CSSProperties}
                            >
                              <svg viewBox="0 0 40 40" aria-hidden="true">
                                <use href="/artwork.svg#g34ac75384b" />
                              </svg>
                            </i>
                          </span>
                          <span>
                            <b>Alex</b>
                            <span>
                              {"어제 "}
                              <b className="at">학교</b>에서 살려 줘서 고마웠어
                            </span>
                          </span>
                        </span>
                        <span className="mut go1">이 대화로 이동</span>
                      </button>
                    </li>
                    <li className="">
                      <button type="button">
                        <span className="rw mut">
                          <span>공지</span>
                          <span className="num end">12월 12일 18:00</span>
                        </span>
                        <span className="rs">
                          <span className="av a24">
                            <i
                              style={{ "--h": "var(--hue-2)" } as CSSProperties}
                            >
                              <svg viewBox="0 0 40 40" aria-hidden="true">
                                <use href="/artwork.svg#g2738321280" />
                              </svg>
                            </i>
                          </span>
                          <span>
                            <b>서아</b>
                            <span>
                              {
                                "수요일과 금요일 21시에 로비에서 모입니다. 장소는 "
                              }
                              <b className="at">학교</b>입니다
                            </span>
                          </span>
                        </span>
                        <span className="mut go1">이 대화로 이동</span>
                      </button>
                    </li>
                  </ul>
                </aside>
              </div>
            </div>
          </div>
        </section>
      </div>
      <Agent />
    </>
  );
}
