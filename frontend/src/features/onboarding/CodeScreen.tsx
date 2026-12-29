import { entryWarning, needsConfirmation } from "../room/entryWarning";
import { Link, useLocation } from "react-router";
import { useDemo } from "../../app/store";
import { useInvitation } from "./invitation";
import { CodeInput } from "./CodeInput";

export function CodeScreen({ showError = false }: { showError?: boolean }) {
  const { state } = useLocation();
  const code = useDemo((s) => s.code);
  const failure = useInvitation((s) => s.failure);
  const invalid = showError && (failure ? failure.code === code : !code);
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
              <p className="mut">
                서버 또는 파티방 초대 코드나 링크를 입력해 주세요.
              </p>
            </header>
            {state?.roomAccessLost && (
              <p role="alert">
                방이 종료됐거나 입장 권한이 만료됐어요. 새 초대 코드를 입력해
                주세요.
              </p>
            )}
            {needsConfirmation("join") && (
              <p role="status">
                {entryWarning.join} 초대 코드를 다시 입력해 주세요.
              </p>
            )}
            <div className="room-links">
              <Link to="/rooms/new" state={{ guest: true }}>
                게스트로 방 만들기
              </Link>
            </div>
            <div className="fld">
              <span className="lb">초대 코드</span>
              <label className={invalid ? "inp cdi bad" : "inp cdi foc"}>
                <span className="code-slots">
                  <CodeInput locked={false} invalid={invalid} />
                  <span aria-hidden="true" className="code-rest">
                    ___-___
                  </span>
                </span>
              </label>
            </div>
            <p className="mut sy-codehint">
              서버 코드는 O, 0, I, i를 제외해요. 숫자 파티 코드는 0으로 시작할
              수 있어요.
            </p>
            {invalid && (
              <p className="err" role="alert" id="invite-error">
                {failure?.expired
                  ? "만료된 초대입니다. 방장에게 새 코드나 초대 링크를 요청해 주세요."
                  : "초대 코드를 다시 확인해 주세요."}
              </p>
            )}
            <button className="btn pri big blk" type="button" data-go="code-ok">
              초대 확인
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
