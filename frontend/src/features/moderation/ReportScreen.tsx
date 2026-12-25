import type { CSSProperties } from "react";
import { ChannelLayout } from "../../shared/layouts";
export function ReportScreen() {
  return (
    <>
      <ChannelLayout />
      <div className="scrim dv-mid">
        <section
          className="dlg t-r w6"
          role="dialog"
          aria-label="무엇을 신고하나요?"
        >
          <header className="dlg-h">
            <div className="grow">
              <h2>무엇을 신고하나요?</h2>
            </div>
            <button
              className="ib"
              type="button"
              aria-label="닫기"
              data-return=""
              data-go="channel-text"
            >
              <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                <use href="/artwork.svg#ga233ce88ca" />
              </svg>
            </button>
          </header>
          <div className="dlg-b">
            <div
              className="row"
              style={{
                paddingTop: "12px",
                paddingRight: "12px",
                paddingBottom: "12px",
                paddingLeft: "12px",
                alignItems: "flex-start",
              }}
            >
              <span className="av">
                <i style={{ "--h": "var(--hue-1)" } as CSSProperties}>
                  <svg viewBox="0 0 40 40" aria-hidden="true">
                    <use href="/artwork.svg#g33b5eabba4" />
                  </svg>
                </i>
              </span>
              <div className="grow">
                <p className="str sm">
                  {"Zoe "}
                  <span className="mut" style={{ fontWeight: "400" }}>
                    로비 음성, 오늘 21:14
                  </span>
                </p>
                <p>“너 때문에 졌잖아, 다시는 오지 마”</p>
              </div>
            </div>
            <div className="fld">
              <span className="lb">대상</span>
              <div className="seg">
                <button type="button" className="on" aria-pressed="true">
                  음성 발언
                </button>
                <button type="button" className="" aria-pressed="false">
                  메시지
                </button>
                <button type="button" className="" aria-pressed="false">
                  계정
                </button>
                <button type="button" className="" aria-pressed="false">
                  서버
                </button>
              </div>
            </div>
            <div className="fld">
              <span className="lb">사유</span>
              <div
                role="radiogroup"
                className="two"
                style={{ rowGap: "8px", columnGap: "8px" }}
              >
                <button
                  className="opt"
                  type="button"
                  role="radio"
                  aria-checked="true"
                  style={{ minHeight: "44px" }}
                >
                  <span className="ck rd on">
                    <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                      <use href="/artwork.svg#g614b95e7d4" />
                    </svg>
                  </span>
                  괴롭힘
                </button>
                <button
                  className="opt"
                  type="button"
                  role="radio"
                  aria-checked="false"
                  style={{ minHeight: "44px" }}
                >
                  <span className="ck rd">
                    <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                      <use href="/artwork.svg#g614b95e7d4" />
                    </svg>
                  </span>
                  혐오 표현
                </button>
                <button
                  className="opt"
                  type="button"
                  role="radio"
                  aria-checked="false"
                  style={{ minHeight: "44px" }}
                >
                  <span className="ck rd">
                    <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                      <use href="/artwork.svg#g614b95e7d4" />
                    </svg>
                  </span>
                  스팸이나 사기
                </button>
                <button
                  className="opt"
                  type="button"
                  role="radio"
                  aria-checked="false"
                  style={{ minHeight: "44px" }}
                >
                  <span className="ck rd">
                    <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                      <use href="/artwork.svg#g614b95e7d4" />
                    </svg>
                  </span>
                  사칭
                </button>
                <button
                  className="opt"
                  type="button"
                  role="radio"
                  aria-checked="false"
                  style={{ minHeight: "44px" }}
                >
                  <span className="ck rd">
                    <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                      <use href="/artwork.svg#g614b95e7d4" />
                    </svg>
                  </span>
                  민감한 이미지
                </button>
                <button
                  className="opt"
                  type="button"
                  role="radio"
                  aria-checked="false"
                  style={{ minHeight: "44px" }}
                >
                  <span className="ck rd">
                    <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                      <use href="/artwork.svg#g614b95e7d4" />
                    </svg>
                  </span>
                  기타
                </button>
              </div>
            </div>
            <div className="fld">
              <span className="lb">덧붙일 말</span>
              <div className="inp">
                <span className="grow t ph">선택 사항</span>
              </div>
            </div>
          </div>
          <footer className="dlg-f">
            <button
              className="row sm grow"
              type="button"
              role="checkbox"
              aria-checked="true"
            >
              <span className="ck on">
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#g614b95e7d4" />
                </svg>
              </span>
              Zoe도 차단
            </button>
            <button
              className="btn qui"
              type="button"
              data-return=""
              data-go="channel-text"
            >
              취소
            </button>
            <button className="btn dan" type="button">
              신고
            </button>
          </footer>
        </section>
      </div>
    </>
  );
}
