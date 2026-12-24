import { ChannelLayout } from "../../shared/layouts";
export function SanctionScreen() {
  return (
    <>
      <ChannelLayout />
      <div className="scrim dv-mid">
        <section
          className="dlg t-r w6"
          role="dialog"
          aria-label="Zoe를 어떻게 제한할까요?"
        >
          <header className="dlg-h">
            <div className="grow">
              <h2>Zoe를 어떻게 제한할까요?</h2>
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
              role="radiogroup"
              className="col"
              style={{ rowGap: "8px", columnGap: "8px" }}
            >
              <button
                className="opt"
                type="button"
                role="radio"
                aria-checked="true"
              >
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#g0577bdb8af" />
                </svg>
                <span className="grow">
                  <span className="str">타임아웃</span>
                  <br />
                  <span className="sm mut">
                    정한 시간 동안 글쓰기와 발언을 막고, 끝나면 되돌립니다.
                  </span>
                </span>
                <span className="ck rd on">
                  <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                    <use href="/artwork.svg#g614b95e7d4" />
                  </svg>
                </span>
              </button>
              <button
                className="opt"
                type="button"
                role="radio"
                aria-checked="false"
              >
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#g30153f3e80" />
                </svg>
                <span className="grow">
                  <span className="str">내보내기</span>
                  <br />
                  <span className="sm mut">
                    지금 서버에서 나갑니다. 초대를 받으면 다시 올 수 있습니다.
                  </span>
                </span>
                <span className="ck rd">
                  <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                    <use href="/artwork.svg#g614b95e7d4" />
                  </svg>
                </span>
              </button>
              <button
                className="opt"
                type="button"
                role="radio"
                aria-checked="false"
              >
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#g609e4ba82b" />
                </svg>
                <span className="grow">
                  <span className="str">차단</span>
                  <br />
                  <span className="sm mut">
                    풀어 줄 때까지 다시 들어올 수 없습니다.
                  </span>
                </span>
                <span className="ck rd">
                  <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                    <use href="/artwork.svg#g614b95e7d4" />
                  </svg>
                </span>
              </button>
            </div>
            <div className="fld">
              <span className="lb">시간</span>
              <div className="seg">
                <button type="button" className="" aria-pressed="false">
                  10분
                </button>
                <button type="button" className="on" aria-pressed="true">
                  1시간
                </button>
                <button type="button" className="" aria-pressed="false">
                  하루
                </button>
                <button type="button" className="" aria-pressed="false">
                  일주일
                </button>
              </div>
            </div>
            <div className="fld">
              <span className="lb">사유</span>
              <div className="inp">
                <span className="grow t">음성 채널에서 반복된 괴롭힘</span>
              </div>
              <span className="hint">
                감사 로그에 남고, 당사자에게도 보입니다.
              </span>
            </div>
          </div>
          <footer className="dlg-f">
            <button
              className="btn qui"
              type="button"
              data-return=""
              data-go="members"
            >
              취소
            </button>
            <button className="btn dan" type="button" data-go="audit">
              1시간 타임아웃
            </button>
          </footer>
        </section>
      </div>
    </>
  );
}
