import { useEffect } from "react";
import {
  connectRoomSession,
  disconnectRoomSession,
  useRoomSession,
} from "./roomSession";
import { useNavigate } from "react-router";
import { move, notify, read } from "../../app/store";
import { roomCode } from "./roomSchemas";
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
  // 방 토큰은 탭 메모리에만 있다. 앱 내부 이동과 달리 문서를 떠나면 복원할 수 없다.
  useEffect(() => {
    if (import.meta.env.DEV || !roomToken || ended) return;
    function warnBeforeLeaving(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener("beforeunload", warnBeforeLeaving);
    return () => window.removeEventListener("beforeunload", warnBeforeLeaving);
  }, [roomToken, ended]);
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
    const call = import.meta.env.DEV ? read().invitedCall : null;
    const invited =
      call?.roomId === current.roomId &&
      call.participantId === current.participantId;
    // 새 방 화면의 숫자 초대는 시연용 통화 정보를 만들지 않는다.
    if (
      !state.left &&
      !invited &&
      !roomCode.safeParse(current.entryCode).success
    )
      return;
    if (import.meta.env.DEV && invited) move(null);
    useSession.setState({ current: null });
    const leftMessage = state.left
      ? state.removedByHost
        ? "방장이 회원님을 내보냈어요."
        : "방에서 퇴장했어요."
      : undefined;
    void navigate("/screens/code", {
      replace: true,
      state: { roomAccessLost: !state.left, leftMessage },
    });
    if (import.meta.env.DEV && leftMessage) notify(leftMessage);
  }, [ended, roomToken, navigate]);
  return null;
}
