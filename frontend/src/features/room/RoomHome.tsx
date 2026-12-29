import { useRef, useState } from "react";
import { CircleHelp } from "lucide-react";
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
  const [help, setHelp] = useState(false);
  const [selection, setSelection] = useState([0, 0]);
  const composing = useRef(false);
  const opening = useRef(false);

  function check(field: HTMLInputElement) {
    if (composing.current || opening.current) return;
    const raw = field.value.normalize("NFKC").trim();
    const value = normalizeInviteInput(raw, input);
    const link = invitePath.exec(value)?.[1];
    // 임의 문자열 속 숫자나 긴 번호 일부를 다른 방의 코드로 조회하지 않는다.
    if (!link && raw.replace(/[\s-]/g, "") !== value) {
      // 미완성 입력은 기존처럼 숫자만 남기되 잘못된 붙여넣기로 자동 이동하지 않는다.
      const partial =
        value && !roomCode.safeParse(value).success ? value : input;
      field.value = partial;
      setInput(partial);
      setInvalid(true);
      return;
    }
    if (field.value !== value) field.value = value;
    setInput(value);
    setInvalid(false);
    if (!link && !roomCode.safeParse(value).success) return;
    // 초대 코드는 주소창이나 브라우저 방문 기록에 남기지 않는다.
    opening.current = true;
    useInvitation.setState({
      pending: { code: link ?? value, originKey: key },
      failure: null,
    });
    void navigate("/rooms/join", { state: { inviteFrom: key } });
  }

  return (
    <div className="web-entry">
      {state?.leftMessage && <p role="status">{state.leftMessage}</p>}
      {state?.roomAccessLost && (
        <p role="alert">
          방이 종료됐거나 입장 권한이 만료됐어요. 새 초대 코드를 입력해 주세요.
        </p>
      )}
      <Link className="btn pri blk" to="/rooms/new" state={{ guest: true }}>
        게스트로 방 만들기
      </Link>
      <div className="fld">
        <div className="invite-label">
          <label htmlFor="room-invite">초대 코드 또는 링크</label>
          <button
            type="button"
            aria-label="입장 도움말"
            aria-expanded={help}
            onClick={() => setHelp(!help)}
          >
            <CircleHelp size={17} aria-hidden="true" />
          </button>
        </div>
        {help && (
          <div className="invite-help">
            숫자 6자리를 입력하거나 초대 링크를 붙여 넣으면 방 정보를 확인해요.
            <RoomRecovery />
          </div>
        )}
        <div className="invite-pin">
          <input
            id="room-invite"
            name="invite"
            inputMode="numeric"
            autoComplete="off"
            spellCheck={false}
            aria-invalid={invalid}
            aria-describedby={invalid ? "invite-error" : "invite-hint"}
            onCompositionStart={() => {
              composing.current = true;
            }}
            onCompositionEnd={(event) => {
              composing.current = false;
              check(event.currentTarget);
            }}
            onChange={(event) => check(event.currentTarget)}
            onSelect={({ currentTarget }) =>
              setSelection([
                currentTarget.selectionStart ?? 0,
                currentTarget.selectionEnd ?? 0,
              ])
            }
            onBlur={() => {
              if (input && !opening.current) setInvalid(true);
            }}
            onKeyDown={(event) => {
              if (
                event.key === "Enter" &&
                !event.nativeEvent.isComposing &&
                !opening.current
              )
                setInvalid(true);
            }}
          />
          <div aria-hidden="true">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <span
                key={i}
                className={
                  i >= selection[0] && i < selection[1]
                    ? "selected"
                    : i === selection[0]
                      ? "cursor"
                      : undefined
                }
              >
                {input[i]}
              </span>
            ))}
          </div>
        </div>
        <span id="invite-hint" className="sr-only">
          숫자 6자리 또는 초대 링크를 입력하면 방 정보로 이동해요.
        </span>
        {invalid && (
          <p id="invite-error" role="alert">
            숫자 6자리 또는 PingPong 초대 링크를 입력해 주세요.
          </p>
        )}
        {needsConfirmation("join") && <p role="status">{entryWarning.join}</p>}
      </div>
    </div>
  );
}
