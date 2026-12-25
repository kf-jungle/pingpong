import { InviteDetails } from "./InviteDetails";
import type { CSSProperties } from "react";
import { CodeInput } from "../onboarding/CodeInput";
export function CodeOkScreen() {
  return (
    <>
      <div className="gt gt-c stp">
        <section className="gt-l t-b">
          <p className="brand">
            <img className="pp-lockup" src="/wordmark.svg" alt="PingPong" />
          </p>
          <div className="x-gp">
            <div className="giv">
              <span className="av a72">
                <i style={{ "--h": "var(--hue-3)" } as CSSProperties}>
                  <svg viewBox="0 0 40 40" aria-hidden="true">
                    <use href="/artwork.svg#g34ac75384b" />
                  </svg>
                </i>
                <span className="st game" />
              </span>
              <p className="mut">Alex님이 초대했습니다</p>
              <InviteDetails />
            </div>
          </div>
        </section>
        <section className="gt-r t-m">
          <div className="gt-in">
            <div className="rev-code">
              <div className="fld">
                <span className="lb">초대 코드</span>
                <label className="inp cdi foc">
                  <span className="code-slots">
                    <CodeInput locked={true} />
                    <span aria-hidden="true" className="code-rest">
                      {" "}
                    </span>
                  </span>
                </label>
              </div>
              <button className="btn qui" type="button" data-go="code">
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#ga23a934b75" />
                </svg>
                바꾸기
              </button>
            </div>
            <div className="cdw">
              <span className="av a40">
                <i style={{ "--h": "var(--hue-0)" } as CSSProperties}>
                  <svg viewBox="0 0 40 40" aria-hidden="true">
                    <use href="/artwork.svg#g41c20931cc" />
                  </svg>
                </i>
              </span>
              <div>
                <p>
                  <b>손님 4821</b>, 한국어로 듣기
                </p>
                <p className="mut">입장한 뒤에도 바꿀 수 있어요.</p>
              </div>
              <button className="btn qui" type="button" data-go="guest">
                프로필 설정
              </button>
            </div>
            <button
              className="btn pri big blk"
              data-enter-server="0"
              data-go="channel-text"
              type="button"
            >
              파티방 입장
            </button>
            <p className="mut">
              음성방에 참여하면 통역을 위한 음성 처리에 동의하게 됩니다.
            </p>
            <p>
              <button className="btn lnk" type="button" data-go="login">
                로그인으로 돌아가기
              </button>
            </p>
          </div>
        </section>
      </div>
    </>
  );
}
