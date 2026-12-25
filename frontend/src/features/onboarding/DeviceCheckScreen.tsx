import { useGo } from "../../app/navigation";
import { useDemo, notify, update } from "../../app/store";
import { missingConsent } from "./consent";
import { OnboardingTwo } from "../../shared/layouts";
export function DeviceCheckScreen() {
  const go = useGo();
  const { consent, micStatus } = useDemo();
  const back = "consent";
  function next() {
    if (missingConsent(consent).length) {
      go(back);
      return;
    }
    if (micStatus !== "granted" && micStatus !== "listenOnly") {
      notify("먼저 마이크 테스트를 진행해 주세요.");
      return;
    }
    update({ mic: micStatus === "granted" });
    if (consent.voiceEnrollment && micStatus === "granted") {
      go("voice-enroll");
      return;
    }
    go("home");
  }
  return (
    <>
      <div className="gt gt-c wide stp">
        <section className="gt-l t-b">
          <p className="brand">
            <img className="pp-lockup" src="/wordmark.svg" alt="PingPong" />
          </p>
          <div className="x-gp">
            <ol className="gt-steps" aria-label="4단계 중 3단계">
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
              <li className="on">
                <i>3</i>
                <span>마이크와 스피커</span>
              </li>
              <li className="">
                <i>4</i>
                <span>목소리</span>
              </li>
            </ol>
          </div>
        </section>
        <section className="gt-r t-m">
          <div className="gt-in">
            <header>
              <h1>마이크와 스피커 점검</h1>
            </header>
            <OnboardingTwo />
            <div className="gt-f">
              <button className="btn qui" type="button" data-go={back}>
                뒤로
              </button>
              <button className="btn pri big" type="button" onClick={next}>
                다음
              </button>
            </div>
          </div>
        </section>
      </div>
    </>
  );
}
