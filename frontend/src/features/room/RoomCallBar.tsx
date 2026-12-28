import { Mic, MicOff, PhoneOff, X } from "lucide-react";
import { Link, useLocation } from "react-router";
import { connectionLabels } from "../call/callLabels";
import {
  leaveRoomCall,
  setRoomMicrophone,
  startRoomSound,
  useRoomCall,
} from "./roomCall";
import "./currentRoom.css";

/** 통화 제어가 없는 화면에서도 마이크를 끄고 통화를 나갈 수 있게 한다. */
export function RoomCallBar() {
  const { pathname } = useLocation();
  // 방 화면과 홈에는 제어 버튼이 있다. 방을 불러오지 못해 버튼이 사라지면 그 화면이 CallBar를 보여 준다.
  if (pathname === "/rooms/current" || pathname === "/screens/home")
    return null;
  return <CallBar />;
}

export function CallBar() {
  const { call, error } = useRoomCall();
  const inRoom = useLocation().pathname === "/rooms/current";
  if (!call && !error) return null;
  const status = call && "음성 " + connectionLabels[call.connection];
  const Icon = call?.micOn ? Mic : MicOff;
  return (
    <aside className="cr-ui cr-callbar" aria-label="음성 통화">
      {inRoom ? (
        status && <b>{status}</b>
      ) : (
        <Link to="/rooms/current">
          {status && status + " · "}방으로 돌아가기
        </Link>
      )}
      {call ? (
        <>
          {call.soundBlocked && (
            <button type="button" onClick={startRoomSound}>
              소리 켜기
            </button>
          )}
          <button
            type="button"
            aria-label="마이크"
            aria-pressed={call.micOn}
            title={call.micOn ? "마이크 끄기" : "마이크 켜기"}
            onClick={() => void setRoomMicrophone(!call.micOn)}
          >
            <Icon size={18} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="cr-danger"
            aria-label="통화 나가기"
            title="통화 나가기"
            onClick={leaveRoomCall}
          >
            <PhoneOff size={18} aria-hidden="true" />
          </button>
        </>
      ) : (
        <button
          type="button"
          aria-label="안내 닫기"
          title="안내 닫기"
          onClick={leaveRoomCall}
        >
          <X size={18} aria-hidden="true" />
        </button>
      )}
      {error && <p role="alert">{error}</p>}
    </aside>
  );
}
