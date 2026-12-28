import { useEffect } from "react";
import {
  connectRoomSession,
  disconnectRoomSession,
  useRoomSession,
} from "./roomSession";
import { useNavigate } from "react-router";
import { move, notify, read } from "../../app/store";
import { roomCode } from "./roomSchemas";
import { joinRoomCall } from "./roomCall";
import { useRoom } from "./useRoom";
import { useSession } from "./session";

// 경로나 동의 객체 갱신은 연결 수명에 영향을 주지 않는다.
export function RoomRealtime() {
  const navigate = useNavigate();
  const ended = useRoomSession(
    (s) => s.connectionState === "disconnected" && !!s.authErrorCode,
  );
  const left = useRoomSession((s) => s.left);
  const currentSession = useSession((s) => s.current);
  const { roomId, participantId, roomToken } = currentSession ?? {};
  const readyForCall = useRoomSession(
    (s) =>
      s.connectionState === "connected" && !s.authErrorCode && !s.syncErrorCode,
  );
  const room = useRoom(
    currentSession?.resumeTarget === "call" ? currentSession : null,
  );
  useEffect(() => {
    if (
      !readyForCall ||
      !room ||
      !currentSession?.entry ||
      currentSession.resumeTarget !== "call" ||
      useSession.getState().current !== currentSession
    )
      return;
    // 재인증이나 경로 전환 때마다 통화를 다시 시작하지 않도록 복귀 요청을 한 번만 소비한다.
    useSession.setState({
      current: { ...currentSession, resumeTarget: undefined },
    });
    void joinRoomCall(currentSession, room, currentSession.livekitToken);
  }, [currentSession, readyForCall, room]);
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
  // 새로고침하면 기존 연결이 끊기고 서버에서 참여 상태를 다시 확인해야 한다.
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
    if (!left && !invited && !roomCode.safeParse(current.entryCode).success)
      return;
    if (import.meta.env.DEV && invited) move(null);
    useSession.setState({ current: null });
    const leftMessage = left
      ? state.removedByHost
        ? "방장이 회원님을 내보냈어요."
        : "방에서 퇴장했어요."
      : undefined;
    void navigate(
      left && !state.removedByHost ? "/screens/login" : "/screens/code",
      {
        replace: true,
        state: { roomAccessLost: !left, leftMessage },
      },
    );
    if (import.meta.env.DEV && leftMessage) notify(leftMessage);
  }, [ended, left, roomToken, navigate]);
  return null;
}
