import { useState } from "react";
import { useGo } from "../../app/navigation";
import { useDemo, update } from "../../app/store";
import { consentOptions, missingConsent } from "./consent";
import { LanguageFields } from "./LanguageFields";

export function ConsentScreen() {
  const go = useGo();
  const consent = useDemo((s) => s.consent);
  const [attempted, setAttempted] = useState(false);
  const missing = missingConsent(consent);
  function next() {
    setAttempted(true);
    if (missing.length) return;
    update({ micStatus: "idle" });
    go("device-check");
  }
  return (
    <>
      <div className="gt gt-c stp entry-consent">
        <section className="gt-l t-b">
          <p className="brand">
            <img className="pp-lockup" src="/wordmark.svg" alt="PingPong" />
          </p>
          <div className="x-gp">
            <ol className="gt-steps" aria-label="4단계 중 2단계">
              <li className="done">
                <i>
                  <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                    <use href="/artwork.svg#g614b95e7d4" />
                  </svg>
                </i>
                <span>프로필</span>
              </li>
              <li className="on">
                <i>2</i>
                <span>언어와 동의</span>
              </li>
              <li className="">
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
              <h1>말할 언어와 들을 언어</h1>
              <p className="mut">
                지금은 모의 통화예요. 음성이나 텍스트를 외부로 보내지 않아요.
              </p>
            </header>
            <LanguageFields />
            <div className="consent-options" role="group" aria-label="동의">
              {consentOptions.map(([key, title, description, required]) => (
                <button
                  className="opt"
                  type="button"
                  key={key}
                  role="checkbox"
                  aria-checked={consent[key]}
                  aria-invalid={attempted && required && !consent[key]}
                  onClick={(e) => {
                    e.stopPropagation();
                    update({
                      consent: { ...consent, [key]: !consent[key] },
                      micStatus: "idle",
                    });
                  }}
                >
                  <span className={consent[key] ? "ck on" : "ck"}>
                    <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                      <use href="/artwork.svg#g614b95e7d4" />
                    </svg>
                  </span>
                  <span className="grow">
                    <span className="str">
                      {title}{" "}
                      <small className={required ? "" : "mut"}>
                        {required ? "(필수)" : "(선택)"}
                      </small>
                    </span>
                    <span className="sm mut">{description}</span>
                  </span>
                </button>
              ))}
            </div>
            {attempted && missing.length > 0 && (
              <p role="alert" className="entry-error">
                {missing.map(([, title]) => title).join(", ")} 항목에 동의해
                주세요.
              </p>
            )}
            <div className="gt-f">
              <button className="btn lnk" type="button" data-go="set-privacy">
                처리 방침 보기
              </button>
              <span className="grow" />
              <button
                className="btn qui"
                type="button"
                onClick={() => go("profile-setup")}
              >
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
