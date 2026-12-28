import { Link } from "react-router";
import { CodeInput } from "../onboarding/CodeInput";
export function LoginScreen() {
  return (
    <>
      <div className="gt gt-c wide">
        <section className="gt-l t-b">
          <p className="brand">
            <img className="pp-lockup" src="/wordmark.svg" alt="PingPong" />
          </p>
        </section>
        <section className="gt-r t-m">
          <div className="gt-in">
            <div className="lg2">
              <div className="lgf">
                <h1 className="h1 xl">로그인</h1>
                <p className="sy-feedback" role="alert" />
                <button className="btn big blk" type="button" data-go="consent">
                  <svg
                    viewBox="0 0 24 24"
                    width="18"
                    height="18"
                    aria-hidden="true"
                  >
                    <use href="/artwork.svg#g4fe74563fe" />
                  </svg>
                  Google로 계속하기
                </button>
                <div
                  className="day"
                  style={{
                    marginTop: "0px",
                    marginRight: "0px",
                    marginBottom: "0px",
                    marginLeft: "0px",
                  }}
                >
                  또는
                </div>
                <div className="fld">
                  <span className="lb">이메일</span>
                  <input
                    className="rev-input"
                    name="email"
                    type="email"
                    aria-label="이메일"
                    placeholder="name@example.com"
                    defaultValue="doyun@example.com"
                  />
                </div>
                <button
                  className="btn pri big blk"
                  type="button"
                  data-go="login-code"
                >
                  인증번호 받기
                </button>
                <p className="sm mut">
                  {"비밀번호를 쓰는 계정인가요? "}
                  <button
                    className="btn lnk sm"
                    type="button"
                    data-go="password"
                  >
                    비밀번호로 로그인
                  </button>
                </p>
              </div>
              <section className="lgc">
                <h2>초대 코드를 받았나요?</h2>
                <div className="room-links">
                  <Link to="/rooms/new">게스트로 방 만들기</Link>
                </div>
                <p className="mut">가입 없이 서버에 입장할 수 있어요.</p>
                <div className="fld">
                  <span className="lb">초대 코드</span>
                  <label className="inp cdi">
                    <span className="code-slots">
                      <CodeInput locked={false} />
                      <span aria-hidden="true" className="code-rest">
                        ___-___
                      </span>
                    </span>
                  </label>
                </div>
                <button className="btn blk" type="button" data-go="code">
                  초대 코드로 입장
                </button>
              </section>
            </div>
          </div>
        </section>
      </div>
    </>
  );
}
