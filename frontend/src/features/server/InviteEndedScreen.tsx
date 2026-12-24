import { useDemo } from "../../app/store";
import type { CSSProperties } from "react";
import { ServerLayout2 } from "../../shared/layouts";
export function InviteEndedScreen() {
  const code = useDemo((s) => s.inviteCode),
    link = "pingpong.example/s/room/9/" + code;
  return (
    <>
      <ServerLayout2 />
      <div className="scrim dv-mid">
        <section
          className="dlg t-r w6"
          role="dialog"
          aria-label="서버에 초대하기"
        >
          <header className="dlg-h">
            <div className="grow">
              <h2>서버에 초대하기</h2>
              <p className="mut">
                배틀그라운드 서버에서 ‘가볍게 듀오’ 파티가 맨 위에 표시돼요.
              </p>
            </div>
            <button
              className="ib"
              type="button"
              aria-label="닫기"
              data-return=""
              data-go="channel-text"
              data-tab="board"
            >
              <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                <use href="/artwork.svg#ga233ce88ca" />
              </svg>
            </button>
          </header>
          <div className="dlg-b">
            <div className="pp-invite">
              <b>가볍게 듀오</b>
              <span>도윤의 파티 2 · 1/2명 · 서버 멤버 누구나</span>
            </div>
            <ul className="ls ivl">
              <li className="li">
                <span className="av a32">
                  <i style={{ "--h": "var(--hue-2)" } as CSSProperties}>
                    <svg viewBox="0 0 40 40" aria-hidden="true">
                      <use href="/artwork.svg#g2738321280" />
                    </svg>
                  </i>
                </span>
                <div className="grow">
                  <p className="t str">서아</p>
                  <p className="t sm mut">온라인</p>
                </div>
                <span className="lang" data-l="KO">
                  KO
                </span>
                <button className="btn" type="button" disabled>
                  초대
                </button>
              </li>
              <li className="li">
                <span className="av a32">
                  <i style={{ "--h": "var(--hue-5)" } as CSSProperties}>
                    <svg viewBox="0 0 40 40" aria-hidden="true">
                      <use href="/artwork.svg#g6df2d0b1a3" />
                    </svg>
                  </i>
                  <span className="st idle" />
                </span>
                <div className="grow">
                  <p className="t str">Mia</p>
                  <p className="t sm mut">자리 비움 12분째</p>
                </div>
                <span className="lang" data-l="EN">
                  EN
                </span>
                <button className="btn" type="button" disabled>
                  초대
                </button>
              </li>
            </ul>
            <div className="fld">
              <span className="lb">받을 사람이 쓰는 언어</span>
              <div className="seg">
                <button type="button" className="on" aria-pressed="true">
                  한국어
                </button>
                <button type="button" className="" aria-pressed="false">
                  English
                </button>
                <button type="button" className="" aria-pressed="false">
                  <span lang="ja">日本語</span>
                </button>
                <button type="button" className="" aria-pressed="false">
                  <span lang="zh">中文</span>
                </button>
              </div>
            </div>
            <div className="qt" lang="ko" data-invite="0">
              배틀그라운드 서버에 초대합니다! pingpong.example/s/room/9/{code}
              서버 안에서 함께할 파티를 골라 보세요.
            </div>
            <button
              className="btn pri big blk"
              type="button"
              disabled
              data-copy={link}
            >
              <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                <use href="/artwork.svg#g12a9dc8c10" />
              </svg>
              초대 문구 복사
            </button>
            <div className="two ivc">
              <div className="fld">
                <span className="lb">서버 초대 링크</span>
                <div className="inp">
                  <button
                    type="button"
                    className="t pa-link"
                    data-visit=""
                    title={link}
                    disabled
                  >
                    pingpong.example/s/room/9/{code}
                  </button>
                  <button
                    className="btn"
                    type="button"
                    disabled
                    data-copy={link}
                  >
                    <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                      <use href="/artwork.svg#g84bed30459" />
                    </svg>
                    링크 복사
                  </button>
                </div>
              </div>
              <div className="fld">
                <span className="lb">초대 코드</span>
                <div className="inp">
                  <span className="grow t">
                    <span className="num">{code}</span>
                  </span>
                </div>
              </div>
            </div>
            <p className="mut sy-codehint">
              서버 코드는 O, 0, I, i를 제외해요. 숫자 파티 코드는 0으로 시작할
              수 있어요.
            </p>
            <div className="pp-ticket" data-ticket="9">
              <div className="pp-row">
                <button type="button" className="btn qui" data-pp="reissue">
                  코드 재발급
                </button>
              </div>
              <p className="pp-note">
                링크 비활성화 완료 · 이전 코드는 사용할 수 없어요.
              </p>
            </div>
          </div>
          <footer className="dlg-f">
            <button
              type="button"
              className="btn"
              data-tab="board"
              data-go="channel-text"
            >
              서버로 이동
            </button>
            <button className="btn pri" type="button" data-go="party-call">
              <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                <use href="/artwork.svg#g439b60590d" />
              </svg>
              음성방으로
            </button>
          </footer>
        </section>
      </div>
    </>
  );
}
