import { Link } from "react-router";
import type { ReactNode } from "react";
import { GoogleLogin } from "../account/GoogleLogin";
import { LoginNotice } from "../account/LoginNotice";
import { RoomHome } from "../room/RoomHome";
export function LoginScreen({ children }: { children?: ReactNode }) {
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
                {import.meta.env.DEV ? (
                  <p className="sy-feedback" role="alert" />
                ) : (
                  <>
                    <p className="mut web-note">
                      이메일 로그인은 준비 중이에요. Google로 로그인하거나
                      게스트로 바로 시작할 수 있어요.
                    </p>
                    <LoginNotice />
                  </>
                )}
                {import.meta.env.DEV ? (
                  <button
                    className="btn big blk"
                    type="button"
                    data-go="consent"
                  >
                    <svg
                      viewBox="0 0 24 24"
                      width="18"
                      height="18"
                      aria-hidden="true"
                    >
                      <use href="/game-icons.svg#g4fe74563fe" />
                    </svg>
                    Google로 계속하기
                  </button>
                ) : (
                  <GoogleLogin>Google로 계속하기</GoogleLogin>
                )}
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
                    defaultValue={
                      import.meta.env.DEV ? "doyun@example.com" : ""
                    }
                    disabled={!import.meta.env.DEV}
                  />
                </div>
                <button
                  className="btn pri big blk"
                  type="button"
                  data-go="login-code"
                  disabled={!import.meta.env.DEV}
                >
                  인증번호 받기
                </button>
                <p className="sm mut">
                  {"비밀번호를 쓰는 계정인가요? "}
                  {import.meta.env.DEV ? (
                    <button
                      className="btn lnk sm"
                      type="button"
                      data-go="password"
                    >
                      비밀번호로 로그인
                    </button>
                  ) : (
                    <Link to="/screens/password">비밀번호로 로그인</Link>
                  )}
                </p>
              </div>
              <section className="lgc">
                <h2>초대 코드를 받았나요?</h2>
                {children ?? (
                  <>
                    <p className="mut">가입 없이 임시방에 입장할 수 있어요.</p>
                    <RoomHome />
                  </>
                )}
              </section>
            </div>
          </div>
        </section>
      </div>
    </>
  );
}
