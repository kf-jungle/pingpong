import { MicPermissionHelp } from "./MicPermissionHelp";
import { useGo } from "../../app/navigation";
import { MicrophoneTest } from "./MicrophoneTest";
export function MicDeniedScreen() {
  const go = useGo();
  return (
    <>
      <div className="gt gt-c stp">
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
              <h1>마이크 권한이 필요해요</h1>
              <p className="mut">
                마이크를 허용한 뒤 이 화면에서 다시 테스트해 주세요.
              </p>
            </header>
            <MicPermissionHelp />
            <MicrophoneTest retry />
            <div className="gt-f">
              <button
                className="btn qui"
                type="button"
                onClick={() => go.back("device-check")}
              >
                이전 화면으로
              </button>
            </div>
          </div>
        </section>
      </div>
    </>
  );
}
