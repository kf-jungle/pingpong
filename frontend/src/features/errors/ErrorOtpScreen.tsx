export function ErrorOtpScreen() {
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
            <h1>인증번호를 입력하세요</h1>
            <p className="pp-note">doyun@example.com · 시연용 번호 482913</p>
            <input
              className="rev-input"
              name="otp"
              inputMode="numeric"
              aria-label="이메일 인증번호"
              maxLength={6.0}
              placeholder="인증번호 입력"
              defaultValue=""
            />
            <p className="pp-note" role="status">
              인증번호가 만료됐어요. 새 번호를 받아 주세요.
            </p>
            <p className="sy-feedback" role="alert" />
            <button
              type="button"
              className="btn pri big blk"
              data-pp="verify"
              disabled
            >
              확인
            </button>
            <button type="button" className="btn qui" data-pp="resend">
              다시 받기
            </button>
            <button className="btn qui" type="button" data-go="login">
              로그인으로 돌아가기
            </button>
          </div>
        </section>
      </div>
    </>
  );
}
