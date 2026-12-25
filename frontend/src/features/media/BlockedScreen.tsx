import { people, useDemo } from "../../app/store";
import type { CSSProperties } from "react";
import { Agent } from "../agent/Agent";
import { MiniBar } from "../call/Controls";
import {
  MediaDiv,
  MediaDiv2,
  MediaPageHeader,
  PartyRegion,
} from "../../shared/layouts";
export function BlockedScreen() {
  const selected = useDemo((s) => s.selected);
  const [name] = people[selected];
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
              <MediaPageHeader />
              <MiniBar />
              <div className="pg-s">
                <div className="pad col frs">
                  <div className="pp-info">
                    <b>차단한 사람</b>
                    <div className="pp-row">
                      <div>
                        <b>{name}</b>
                      </div>
                      <button
                        type="button"
                        className="btn"
                        data-pp={"unblock:" + selected}
                      >
                        차단 해제
                      </button>
                    </div>
                  </div>
                  <div className="inp">
                    <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                      <use href="/artwork.svg#g9209ec9a2a" />
                    </svg>
                    <span className="grow t ph">이름이나 번호로 찾기</span>
                  </div>
                  <div>
                    <p className="cat">지금 함께 통화 중 2</p>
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
                            {"Haruto "}
                            <span className="mut num">#7755</span>
                          </p>
                          <p className="t sm mut">로비</p>
                        </div>
                        <span className="lang" data-l="JA">
                          JA
                        </span>
                        <button
                          className="ib"
                          type="button"
                          aria-label="Haruto 통화 보기"
                          data-peer="haru"
                          data-go="dm-call"
                        >
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
                            <use href="/artwork.svg#ga5f1e0326e" />
                          </svg>
                        </button>
                        <button
                          className="ib"
                          type="button"
                          aria-label="Haruto에게 메시지 보내기"
                          data-peer="haru"
                          data-go="dm"
                        >
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
                            <use href="/artwork.svg#gfc1cb0db77" />
                          </svg>
                        </button>
                        <button
                          className="ib"
                          type="button"
                          aria-label="Haruto 더 보기"
                          data-quick=""
                          data-user="haru"
                          data-friend=""
                        >
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
                            <use href="/artwork.svg#g8778fd626b" />
                          </svg>
                        </button>
                      </li>
                      <li className="li">
                        <span className="av a40">
                          <i style={{ "--h": "var(--hue-4)" } as CSSProperties}>
                            <svg viewBox="0 0 40 40" aria-hidden="true">
                              <use href="/artwork.svg#ge2fe449171" />
                            </svg>
                          </i>
                          <span className="st game" />
                        </span>
                        <div className="grow">
                          <p className="t str">
                            <span lang="zh">小雨</span>{" "}
                            <span className="mut num">#2290</span>
                          </p>
                          <p className="t sm mut">배틀그라운드 게임 중</p>
                        </div>
                        <span className="lang" data-l="ZH">
                          ZH
                        </span>
                        <button
                          className="ib"
                          type="button"
                          aria-label="小雨 통화 보기"
                          data-peer="yu"
                          data-go="dm-call"
                        >
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
                            <use href="/artwork.svg#ga5f1e0326e" />
                          </svg>
                        </button>
                        <button
                          className="ib"
                          type="button"
                          aria-label="小雨에게 메시지 보내기"
                          data-peer="yu"
                          data-go="dm"
                        >
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
                            <use href="/artwork.svg#gfc1cb0db77" />
                          </svg>
                        </button>
                        <button
                          className="ib"
                          type="button"
                          aria-label="小雨 더 보기"
                          data-quick=""
                          data-user="yu"
                          data-friend=""
                        >
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
                            <use href="/artwork.svg#g8778fd626b" />
                          </svg>
                        </button>
                      </li>
                    </ul>
                  </div>
                  <MediaDiv />
                  <MediaDiv2 />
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
