import type { CSSProperties } from "react";
export function ProfileSetupScreen() {
  return (
    <>
      <div className="gt gt-c stp">
        <section className="gt-l t-b">
          <p className="brand">
            <img className="pp-lockup" src="/wordmark.svg" alt="PingPong" />
          </p>
          <div className="x-gp">
            <ol className="gt-steps" aria-label="4단계 중 1단계">
              <li className="on">
                <i>1</i>
                <span>프로필</span>
              </li>
              <li className="">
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
              <h1>친구에게 보일 모습</h1>
            </header>
            <div className="row g24">
              <span className="av a96">
                <i style={{ "--h": "var(--hue-0)" } as CSSProperties}>
                  <svg viewBox="0 0 40 40" aria-hidden="true">
                    <use href="/artwork.svg#g41c20931cc" />
                  </svg>
                </i>
              </span>
              <div className="col" style={{ rowGap: "8px", columnGap: "8px" }}>
                <div className="row">
                  <button className="btn" type="button">
                    <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                      <use href="/artwork.svg#gee9d5cc89a" />
                    </svg>
                    사진 올리기
                  </button>
                  <button className="btn qui" type="button">
                    지우기
                  </button>
                </div>
                <p className="hint">8MB 이하 JPG, PNG</p>
              </div>
            </div>
            <div className="fld">
              <span className="lb">닉네임</span>
              <div className="inp foc">
                <span className="grow t">도윤</span>
                <span className="mut num">#4821</span>
              </div>
              <span className="hint">
                같은 이름이 있어도 뒤의 번호로 구분합니다.
              </span>
            </div>
            <div className="fld">
              <span className="lb">화면 언어</span>
              <div className="inp">
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#gb1eed66f75" />
                </svg>
                <span className="grow t">한국어</span>
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#ge28539fde2" />
                </svg>
              </div>
              <span className="hint">
                메뉴와 버튼에만 적용됩니다. 통역 언어는 다음 단계에서 고릅니다.
              </span>
            </div>
            <div className="gt-f">
              <button className="btn pri big" type="button" data-go="consent">
                다음
              </button>
            </div>
          </div>
        </section>
      </div>
    </>
  );
}
