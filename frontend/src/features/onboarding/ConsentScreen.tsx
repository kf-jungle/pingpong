import { useDemo, update } from "../../app/store";
export function ConsentScreen() {
  const consent = useDemo((s) => s.consent);
  return (
    <>
      <div className="gt gt-c stp">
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
                내 말은 글자로 바뀌고, 번역되고, 합성 음성으로 상대에게
                전달됩니다.
              </p>
            </header>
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
            <div
              className="col"
              role="group"
              aria-label="동의"
              style={{ rowGap: "8px", columnGap: "8px" }}
            >
              <button
                className="opt"
                type="button"
                role="checkbox"
                aria-checked={consent.mic}
                onClick={(e) => {
                  e.stopPropagation();
                  update({ consent: { ...consent, mic: !consent.mic } });
                }}
              >
                <span className={consent.mic ? "ck on" : "ck"}>
                  <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                    <use href="/artwork.svg#g614b95e7d4" />
                  </svg>
                </span>
                <span className="grow">
                  <span className="str">마이크 테스트</span>
                  <br />
                  <span className="sm mut">
                    소리 크기와 인식 결과를 확인하는 데만 씁니다.
                  </span>
                </span>
              </button>
              <button
                className="opt"
                type="button"
                role="checkbox"
                aria-checked={consent.voice}
                onClick={(e) => {
                  e.stopPropagation();
                  update({ consent: { ...consent, voice: !consent.voice } });
                }}
              >
                <span className={consent.voice ? "ck on" : "ck"}>
                  <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                    <use href="/artwork.svg#g614b95e7d4" />
                  </svg>
                </span>
                <span className="grow">
                  <span className="str">목소리 등록</span>
                  <br />
                  <span className="sm mut">
                    번역 음성을 내 목소리로 만들 때 씁니다. 언제든 지울 수
                    있습니다.
                  </span>
                </span>
              </button>
              <button
                className="opt"
                type="button"
                role="checkbox"
                aria-checked={consent.history}
                onClick={(e) => {
                  e.stopPropagation();
                  update({
                    consent: { ...consent, history: !consent.history },
                  });
                }}
              >
                <span className={consent.history ? "ck on" : "ck"}>
                  <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                    <use href="/artwork.svg#g614b95e7d4" />
                  </svg>
                </span>
                <span className="grow">
                  <span className="str">대화 기록 보관</span>
                  <br />
                  <span className="sm mut">
                    통화마다 전원이 다시 동의해야 기록을 시작해요. 거절해도
                    통화할 수 있어요.
                  </span>
                </span>
              </button>
            </div>
            <div className="gt-f">
              <button className="btn lnk" type="button" data-go="set-privacy">
                처리 방침 보기
              </button>
              <span className="grow" />
              <button className="btn qui" type="button" data-go="profile-setup">
                뒤로
              </button>
              <button
                className="btn pri big"
                type="button"
                data-go={
                  consent.mic
                    ? "device-check"
                    : consent.voice
                      ? "voice-enroll"
                      : "home"
                }
              >
                다음
              </button>
            </div>
          </div>
        </section>
      </div>
    </>
  );
}
