import type { CSSProperties } from "react";
import { Agent } from "../agent/Agent";
import { MiniBar } from "../call/Controls";
import { PartyAccountTools } from "../../shared/layouts";
import { ServerSidebar } from "../workspace/ServerSidebar";
export function ChannelForumScreen() {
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
                  <h1>맵별 공략</h1>
                  <span className="mut t">글마다 답글을 따로 모읍니다</span>
                </div>
                <div className="ph-x">
                  <button className="btn pri" type="button">
                    <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                      <use href="/artwork.svg#ga23a934b75" />
                    </svg>
                    새 글 쓰기
                  </button>
                </div>
                <PartyAccountTools />
              </header>
              <MiniBar />
              <div className="pg-s">
                <div className="pad col">
                  <div className="fb" role="group" aria-label="맵">
                    <button type="button" aria-pressed="true" className="on">
                      {"전체 "}
                      <span className="num">24</span>
                    </button>
                    <button type="button" aria-pressed="false" className="">
                      {"에란겔 "}
                      <span className="num">9</span>
                    </button>
                    <button type="button" aria-pressed="false" className="">
                      {"미라마 "}
                      <span className="num">6</span>
                    </button>
                    <button type="button" aria-pressed="false" className="">
                      {"사녹 "}
                      <span className="num">4</span>
                    </button>
                    <button type="button" aria-pressed="false" className="">
                      {"공통 "}
                      <span className="num">5</span>
                    </button>
                    <span className="end">
                      <button className="btn qui" type="button">
                        <svg
                          className="ic"
                          viewBox="0 0 24 24"
                          aria-hidden="true"
                        >
                          <use href="/artwork.svg#ge28539fde2" />
                        </svg>
                        최근 답글순
                      </button>
                    </span>
                  </div>
                  <div>
                    <p className="cat">고정한 글</p>
                    <ul className="ls">
                      <li className="li">
                        <span className="av a40">
                          <i style={{ "--h": "var(--hue-2)" } as CSSProperties}>
                            <svg viewBox="0 0 40 40" aria-hidden="true">
                              <use href="/artwork.svg#g2738321280" />
                            </svg>
                          </i>
                        </span>
                        <div className="grow">
                          <p className="t str">
                            처음 온 분은 이 글부터 읽어 주세요
                          </p>
                          <p className="t sm mut">
                            서아: 맵 이름과 줄임말을 정리했습니다
                          </p>
                        </div>
                        <span className="mut fm1">안내</span>
                        <span className="mut fm2">답글 24개</span>
                        <span className="mut fm3">3일 전</span>
                      </li>
                    </ul>
                  </div>
                  <div>
                    <p className="cat">최근 답글이 달린 글</p>
                    <ul className="ls">
                      <li className="li">
                        <span className="av a40">
                          <i style={{ "--h": "var(--hue-1)" } as CSSProperties}>
                            <svg viewBox="0 0 40 40" aria-hidden="true">
                              <use href="/artwork.svg#g843f3160f8" />
                            </svg>
                          </i>
                        </span>
                        <div className="grow">
                          <p className="t str">
                            학교 옥상에서 오래 버티는 법
                            <span className="tag1">새 답글 3</span>
                          </p>
                          <p className="t sm mut">
                            Haruto: 계단 두 곳을 연막으로 막으면 됩니다
                          </p>
                        </div>
                        <span className="mut fm1">에란겔</span>
                        <span className="mut fm2">답글 18개</span>
                        <span className="mut fm3">12분 전</span>
                      </li>
                      <li className="li">
                        <span className="av a40">
                          <i style={{ "--h": "var(--hue-4)" } as CSSProperties}>
                            <svg viewBox="0 0 40 40" aria-hidden="true">
                              <use href="/artwork.svg#ge2fe449171" />
                            </svg>
                          </i>
                        </span>
                        <div className="grow">
                          <p className="t str">
                            차량 스폰 위치, 이번 패치 기준
                            <span className="tag1">새 답글 1</span>
                          </p>
                          <p className="t sm mut">
                            <span lang="zh">小雨</span>: 북쪽 주유소 자리가
                            바뀌었어요
                          </p>
                        </div>
                        <span className="mut fm1">에란겔</span>
                        <span className="mut fm2">답글 31개</span>
                        <span className="mut fm3">1시간 전</span>
                      </li>
                      <li className="li">
                        <span className="av a40">
                          <i style={{ "--h": "var(--hue-3)" } as CSSProperties}>
                            <svg viewBox="0 0 40 40" aria-hidden="true">
                              <use href="/artwork.svg#g34ac75384b" />
                            </svg>
                          </i>
                        </span>
                        <div className="grow">
                          <p className="t str">사막 맵 저격 자리 모음</p>
                          <p className="t sm mut">
                            Alex: 바위 위에서 내려다보는 각도 사진이 있어요
                          </p>
                        </div>
                        <span className="mut fm1">미라마</span>
                        <span className="mut fm2">답글 9개</span>
                        <span className="mut fm3">어제</span>
                      </li>
                      <li className="li">
                        <span className="av a40">
                          <i style={{ "--h": "var(--hue-5)" } as CSSProperties}>
                            <svg viewBox="0 0 40 40" aria-hidden="true">
                              <use href="/artwork.svg#g6df2d0b1a3" />
                            </svg>
                          </i>
                        </span>
                        <div className="grow">
                          <p className="t str">초반 파밍 5분 안에 끝내기</p>
                          <p className="t sm mut">
                            Mia: 이동 순서를 영상으로 찍었어요
                          </p>
                        </div>
                        <span className="mut fm1">사녹</span>
                        <span className="mut fm2">답글 14개</span>
                        <span className="mut fm3">어제</span>
                      </li>
                      <li className="li">
                        <span className="av a40">
                          <i style={{ "--h": "var(--hue-2)" } as CSSProperties}>
                            <svg viewBox="0 0 40 40" aria-hidden="true">
                              <use href="/artwork.svg#g1d0dc15627" />
                            </svg>
                          </i>
                        </span>
                        <div className="grow">
                          <p className="t str">비 오는 날 발소리 듣는 설정</p>
                          <p className="t sm mut">
                            Kenji: 헤드셋 이퀄라이저 값이에요
                          </p>
                        </div>
                        <span className="mut fm1">공통</span>
                        <span className="mut fm2">답글 6개</span>
                        <span className="mut fm3">12월 19일</span>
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
