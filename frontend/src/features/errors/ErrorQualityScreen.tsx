import { OnboardingGtL } from "../../shared/layouts";
export function ErrorQualityScreen() {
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
              <p role="status" className="mut">
                소음이 많아 음질이 부족해요. 조용한 곳에서 다시 녹음해 주세요.
              </p>
              <button className="btn" type="button" data-record="start">
                다시 시도
              </button>
            </div>
            <div className="gt-f">
              <button className="btn qui" type="button" data-go="home">
                건너뛰고 기본 음성 쓰기
              </button>
              <button
                className="btn pri big"
                type="button"
                data-go="home"
                disabled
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
