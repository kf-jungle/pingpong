import type { CSSProperties } from "react";
export function GuestScreen() {
  return (
    <>
      <div className="gt gt-c stp">
        <section className="gt-l t-b">
          <p className="brand">
            <img className="pp-lockup" src="/wordmark.svg" alt="PingPong" />
          </p>
          <div className="x-gp">
            <div className="giv">
              <span className="av a72">
                <i style={{ "--h": "var(--hue-3)" } as CSSProperties}>
                  <svg viewBox="0 0 40 40" aria-hidden="true">
                    <use href="/artwork.svg#g34ac75384b" />
                  </svg>
                </i>
                <span className="st game" />
              </span>
              <p className="mut">Alex님이 초대했습니다</p>
              <h2>배틀그라운드 서버</h2>
              <p className="mut">서버에 들어가서 함께할 파티를 고르세요.</p>
            </div>
          </div>
        </section>
        <section className="gt-r t-m">
          <div className="gt-in">
            <header>
              <h1>서버에서 쓸 프로필</h1>
              <p className="mut">가입 없이 입장할 수 있어요.</p>
            </header>
            <div className="fld">
              <span className="lb">닉네임</span>
              <input
                className="rev-input"
                name="guest-name"
                aria-label="닉네임"
                maxLength={20.0}
                defaultValue="도윤"
              />
            </div>
            <div className="pp-flex">
              <label>
                내가 말할 언어
                <select
                  className="rev-input"
                  name="say"
                  aria-label="내가 말할 언어"
                  defaultValue="KO"
                >
                  <option value="KO">한국어</option>
                  <option value="EN">영어</option>
                  <option value="JA">일본어</option>
                  <option value="ZH">중국어</option>
                </select>
              </label>
              <label>
                통역을 들을 언어
                <select
                  className="rev-input"
                  name="hear"
                  aria-label="통역을 들을 언어"
                  defaultValue="KO"
                >
                  <option value="KO">한국어</option>
                  <option value="EN">영어</option>
                  <option value="JA">일본어</option>
                  <option value="ZH">중국어</option>
                </select>
              </label>
            </div>
            <p className="pp-note pp-langs" role="status">
              수신 언어와 같은 발화는 원음으로 바로 들어요.
            </p>
            <button
              className="btn pri big blk"
              data-enter-server="0"
              data-go="channel-text"
              type="button"
            >
              파티방 입장
            </button>
            <p className="mut">
              <button className="btn lnk" type="button" data-go="login">
                이미 계정이 있나요?
              </button>
            </p>
          </div>
        </section>
      </div>
    </>
  );
}
