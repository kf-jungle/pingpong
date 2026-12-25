export function PasswordScreen() {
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
            <h1 className="h1 xl">새 비밀번호 만들기</h1>
            <p className="mut">doyun@example.com 본인 확인을 마쳤습니다.</p>
            <div className="fld">
              <span className="lb">새 비밀번호</span>
              <div className="inp">
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#g14e2f7fa17" />
                </svg>
                <span className="grow t">●●●●●●●●●●●●</span>
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#ge93f8027fe" />
                </svg>
              </div>
            </div>
            <ul className="col sm" style={{ rowGap: "8px", columnGap: "8px" }}>
              <li className="row">
                <svg className="ic s" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#g614b95e7d4" />
                </svg>
                12자 이상
              </li>
              <li className="row">
                <svg className="ic s" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#g614b95e7d4" />
                </svg>
                숫자 또는 기호 포함
              </li>
            </ul>
            <div className="fld">
              <span className="lb">한 번 더 입력</span>
              <div className="inp bad">
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#g14e2f7fa17" />
                </svg>
                <span className="grow t">●●●●●●●●●</span>
              </div>
            </div>
            <p className="err" role="alert">
              <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                <use href="/artwork.svg#gfdad0b8ebc" />
              </svg>
              두 비밀번호가 다릅니다.
            </p>
            <button className="btn pri big blk" type="button" data-go="login">
              비밀번호 바꾸기
            </button>
          </div>
        </section>
      </div>
    </>
  );
}
