import { MicrophoneTest } from "../../features/onboarding/MicrophoneTest";
import type { CSSProperties } from "react";
export function OnboardingTwo() {
  return (
    <>
      <div className="two" style={{ rowGap: "40px", columnGap: "40px" }}>
        <div className="col">
          <div className="fld">
            <span className="lb">마이크</span>
            <MicrophoneTest />
          </div>
        </div>
        <div className="col">
          <div className="fld">
            <span className="lb">스피커 또는 헤드셋</span>
            <div className="inp">
              <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                <use href="/artwork.svg#g439b60590d" />
              </svg>
              <span className="grow t">기본 스피커 (시연)</span>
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
            <button className="btn qui" type="button" data-pp="audio-help">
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
      </section>
    </>
  );
}
