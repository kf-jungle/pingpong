import { useState } from "react";

import { Link, useLocation, useNavigate } from "react-router";
import { useInvitation } from "../onboarding/invitation";
import { entryWarning, needsConfirmation } from "./entryWarning";
import { invitePath, normalizeInviteInput, roomCode } from "./roomSchemas";
import { RoomRecovery } from "./RoomRecovery";
import "./roomHome.css";

export function RoomHome() {
  const navigate = useNavigate();
  const { state, key } = useLocation();
  const [input, setInput] = useState("");
  const [invalid, setInvalid] = useState(false);
  return (
    <div className="web-entry">
      {state?.leftMessage && <p role="status">{state.leftMessage}</p>}
      {state?.roomAccessLost && (
        <p role="alert">
          방이 종료됐거나 입장 권한이 만료됐어요. 새 초대 코드를 입력해 주세요.
        </p>
      )}
      <Link className="btn pri blk" to="/rooms/new">
        게스트로 방 만들기
      </Link>
      <form
        className="fld"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          const code = roomCode.safeParse(input).success
            ? input
            : invitePath.exec(input)?.[1];
          if (!code) {
            setInvalid(true);
            return;
          }
          // 초대 코드는 주소창이나 브라우저 방문 기록에 남기지 않는다.
          useInvitation.setState({
            pending: { code, originKey: key },
            failure: null,
          });
          void navigate("/rooms/join", { state: { inviteFrom: key } });
        }}
      >
        <label htmlFor="room-invite">초대 코드 또는 링크</label>
        <div className="room-fields">
          <input
            className="rev-input"
            id="room-invite"
            name="invite"
            inputMode="numeric"
            placeholder="숫자 6자리 또는 초대 링크"
            value={input}
            required
            autoComplete="off"
            aria-invalid={invalid}
            aria-describedby={invalid ? "invite-error" : undefined}
            onChange={(event) => {
              setInput(normalizeInviteInput(event.target.value, input));
              setInvalid(false);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" && event.nativeEvent.isComposing)
                event.preventDefault();
            }}
          />
          <button className="btn blk" type="submit">
            초대 확인
          </button>
        </div>
        {invalid && (
          <p id="invite-error" role="alert">
            숫자 6자리 또는 PingPong 초대 링크를 입력해 주세요.
          </p>
        )}
        {needsConfirmation("join") && <p role="status">{entryWarning.join}</p>}
      </form>
      <RoomRecovery />
    </div>
  );
}
