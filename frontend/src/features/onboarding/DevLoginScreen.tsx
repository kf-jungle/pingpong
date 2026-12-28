import { Link } from "react-router";
import { CodeInput } from "./CodeInput";
import { LoginScreen } from "./LoginScreen";

export function DevLoginScreen() {
  return (
    <LoginScreen>
      <>
        <div className="room-links">
          <Link to="/rooms/new" state={{ guest: true }}>
            게스트로 방 만들기
          </Link>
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
      </>
    </LoginScreen>
  );
}
