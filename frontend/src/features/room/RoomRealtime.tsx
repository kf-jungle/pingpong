import { useEffect } from "react";
import {
  connectRoomSession,
  disconnectRoomSession,
  useRoomSession,
} from "./roomSession";
import { useNavigate } from "react-router";
import { move, notify, read } from "../../app/store";
import { useSession } from "./session";

// 경로나 동의 객체 갱신은 연결 수명에 영향을 주지 않는다.
export function RoomRealtime() {
  const navigate = useNavigate();
  const ended = useRoomSession(
    (s) => s.connectionState === "disconnected" && !!s.authErrorCode,
  );
  const { roomId, participantId, roomToken } =
    useSession((s) => s.current) ?? {};
  useEffect(() => {
    if (!roomId || !participantId || !roomToken) return;
    let active = true;
    // StrictMode의 첫 정리 직후 폐기될 연결은 서버에 보내지 않는다.
    queueMicrotask(() => {
      if (active) connectRoomSession({ roomId, participantId, roomToken });
    });
    return () => {
      active = false;
      disconnectRoomSession();
    };
  }, [roomId, participantId, roomToken]);
  useEffect(() => {
    if (!ended) return;
    const current = useSession.getState().current;
    const state = useRoomSession.getState();
    if (
      !current ||
      state.connectionState !== "disconnected" ||
      !state.authErrorCode ||
      current.roomToken !== roomToken ||
      current.roomId !== state.roomId
    )
      return;
    const call = read().invitedCall;
    const invited =
      call?.roomId === current.roomId &&
      call.participantId === current.participantId;
    // 일반 방은 기존의 다시 확인 화면을 유지한다. 숫자 초대 통화는 임시 방까지 정리한다.
    if (!state.left && !invited) return;
    if (invited) move(null);
    useSession.setState({ current: null });
    void navigate("/screens/code", {
      replace: true,
      state: { roomAccessLost: !state.left },
    });
    if (!state.left) return;
    notify(
      state.removedByHost
        ? "방장이 회원님을 내보냈어요."
        : "방에서 퇴장했어요.",
    );
  }, [ended, roomToken, navigate]);
  return null;
}
