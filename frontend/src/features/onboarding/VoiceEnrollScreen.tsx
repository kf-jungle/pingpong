import { OnboardingGtL } from "../../shared/layouts";
export function VoiceEnrollScreen() {
  return (
    <>
      <div className="gt gt-c stp">
        <OnboardingGtL />
        <section className="gt-r t-m">
          <div className="gt-in">
            <header>
              <h1>내 목소리 등록</h1>
              <p className="mut">
                한 문장을 읽으면 내 목소리로 통역을 들려줄 수 있어요.
              </p>
            </header>
            <div className="rev-record">
              <p>내가 먼저 들어갈게, 엄호해 줘</p>
              <div data-meter="" hidden>
                <div
                  className="meter"
                  role="meter"
                  aria-label="입력 크기"
                  aria-valuenow={13.0}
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
                  <i className="" />
                  <i className="" />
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
              </div>
              <p role="status" className="mut" />
              <button className="btn" type="button" data-record="start">
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#g6a881dcd08" />
                </svg>
                녹음 시작
              </button>
            </div>
            <div className="gt-f">
              <button className="btn qui" type="button" data-go="home">
                건너뛰고 기본 음성 쓰기
              </button>
              <button
                className="btn pri big"
                type="button"
                disabled
                data-go="home"
              >
                등록
              </button>
            </div>
          </div>
        </section>
      </div>
    </>
  );
}
