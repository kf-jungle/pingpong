import { CodeInput } from "../onboarding/CodeInput";
export function CodeErrorScreen() {
  return (
    <>
      <div className="gt gt-c">
        <section className="gt-l t-b">
          <p className="brand">
            <img className="pp-lockup" src="/wordmark.svg" alt="PingPong" />
          </p>
        </section>
        <section className="gt-r t-m">
          <div className="gt-in">
            <header>
              <h1>초대 코드로 입장</h1>
              <p className="mut">서버 초대 코드나 링크를 입력해 주세요.</p>
            </header>
            <div className="fld">
              <span className="lb">초대 코드</span>
              <label className="inp cdi bad">
                <span className="code-slots">
                  <CodeInput locked={false} />
                  <span aria-hidden="true" className="code-rest">
                    {" "}
                  </span>
                </span>
              </label>
            </div>
            <p className="mut sy-codehint">
              서버 코드는 O, 0, I, i를 제외해요. 숫자 파티 코드는 0으로 시작할
              수 있어요.
            </p>
            <p className="err" role="alert">
              <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                <use href="/artwork.svg#gfdad0b8ebc" />
              </svg>
              없거나 만료된 코드입니다. 초대 코드를 다시 확인해 주세요.
            </p>
            <button className="btn pri big blk" type="button" data-go="code-ok">
              서버 입장
            </button>
            <p>
              <button className="btn lnk" type="button" data-go="login">
                로그인으로 돌아가기
              </button>
            </p>
          </div>
        </section>
      </div>
    </>
  );
}
