import { useGo } from "../../app/navigation";
import { update } from "../../app/store";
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
              <h1>마이크가 막혀 있습니다</h1>
              <p className="mut">
                허용하기 전에는 어떤 소리도 전송하지 않습니다.
              </p>
            </header>
            <div
              className="inp"
              style={{ boxShadow: "inset 0 0 0 1px var(--line-strong)" }}
            >
              <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                <use href="/artwork.svg#ge8d9b8aa9c" />
              </svg>
              <span className="grow">{window.location.host}</span>
              <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                <use href="/artwork.svg#g5f40274c30" />
              </svg>
            </div>
            <ol className="col" style={{ rowGap: "16px", columnGap: "16px" }}>
              <li className="row">
                <span className="num mut" style={{ width: "16px" }}>
                  1
                </span>
                주소창 왼쪽의 사이트 설정을 엽니다.
              </li>
              <li className="row">
                <span className="num mut" style={{ width: "16px" }}>
                  2
                </span>
                마이크를 ‘허용’으로 바꿉니다.
              </li>
              <li className="row">
                <span className="num mut" style={{ width: "16px" }}>
                  3
                </span>
                이 화면으로 돌아와 다시 테스트합니다.
              </li>
            </ol>
            <MicrophoneTest retry />
            <div className="gt-f">
              <button
                className="btn qui"
                type="button"
                onClick={() => {
                  update({ micStatus: "listenOnly" });
                  go.back("device-check");
                }}
              >
                마이크 없이 듣기만
              </button>
            </div>
          </div>
        </section>
      </div>
    </>
  );
}
