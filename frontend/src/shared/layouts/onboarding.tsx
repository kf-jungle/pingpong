import type { CSSProperties } from "react";
export function OnboardingTwo() {
  return (
    <>
      <div className="two" style={{ rowGap: "40px", columnGap: "40px" }}>
        <div className="col">
          <div className="fld">
            <span className="lb">마이크</span>
            <div className="inp">
              <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                <use href="/artwork.svg#g6a881dcd08" />
              </svg>
              <span className="grow t">Yeti Nano</span>
              <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                <use href="/artwork.svg#ge28539fde2" />
              </svg>
            </div>
          </div>
          <div
            className="meter"
            role="meter"
            aria-label="입력 크기"
            aria-valuenow={15.0}
            aria-valuemin={0.0}
            aria-valuemax={24.0}
          >
            <i className="f" />
            <i className="f" />
            <i className="f" />
            <i className="f" />
            <i className="f" />
            <i className="f" />
            <i className="f" />
            <i className="f" />
            <i className="f" />
            <i className="f" />
            <i className="f" />
            <i className="f" />
            <i className="f" />
            <i className="f" />
            <i className="f" />
            <i className="" />
            <i className="" />
            <i className="" />
            <i className="" />
            <i className="" />
            <i className="" />
            <i className="" />
            <i className="" />
            <i className="" />
          </div>
          <p className="sm row">
            <svg className="ic s" viewBox="0 0 24 24" aria-hidden="true">
              <use href="/artwork.svg#g614b95e7d4" />
            </svg>
            잘 들립니다
          </p>
        </div>
        <div className="col">
          <div className="fld">
            <span className="lb">스피커 또는 헤드셋</span>
            <div className="inp">
              <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                <use href="/artwork.svg#g439b60590d" />
              </svg>
              <span className="grow t">Arctis 7</span>
              <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                <use href="/artwork.svg#ge28539fde2" />
              </svg>
            </div>
          </div>
          <div className="row">
            <button className="btn" type="button" data-pp="soundcheck">
              <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                <use href="/artwork.svg#g67a5438663" />
              </svg>
              시험 음성 재생
            </button>
            <button className="btn qui" type="button" data-pp="device">
              안 들려요
            </button>
          </div>
          <div className="row">
            <svg className="ic s" viewBox="0 0 24 24" aria-hidden="true">
              <use href="/artwork.svg#g4b74248cab" />
            </svg>
            <span
              className="sl"
              role="slider"
              aria-label="출력 음량"
              aria-valuenow={70.0}
              aria-valuemin={0.0}
              aria-valuemax={100.0}
              tabIndex={0.0}
              style={{ "--v": "70%" } as CSSProperties}
            />
            <span className="num sm">70</span>
          </div>
        </div>
      </div>
    </>
  );
}
export function OnboardingGtL() {
  return (
    <>
      <section className="gt-l t-b">
        <p className="brand">
          <img className="pp-lockup" src="/wordmark.svg" alt="PingPong" />
        </p>
        <div className="x-gp">
          <ol className="gt-steps" aria-label="4단계 중 4단계">
            <li className="done">
              <i>
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#g614b95e7d4" />
                </svg>
              </i>
              <span>프로필</span>
            </li>
            <li className="done">
              <i>
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#g614b95e7d4" />
                </svg>
              </i>
              <span>언어와 동의</span>
            </li>
            <li className="done">
              <i>
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#g614b95e7d4" />
                </svg>
              </i>
              <span>마이크와 스피커</span>
            </li>
            <li className="on">
              <i>4</i>
              <span>목소리</span>
            </li>
          </ol>
        </div>
      </section>
    </>
  );
}
