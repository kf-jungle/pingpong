import { channelPath } from "../channel/serverApi";
import { openPartyEntry } from "../party/partyNavigation";
import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  connectRoomSession,
  disconnectRoomSession,
  issueRoomCode,
  useRoomSession,
} from "./roomSession";
import { useNavigate } from "react-router";
import { checkAccount, currentMember } from "../account/account";
import { isClosingRoom } from "../account/logout";
import { move, notify, read } from "../../app/store";
import { roomCode } from "./roomSchemas";
import { joinRoomCall, useRoomCall } from "./roomCall";
import { useRoom } from "./useRoom";
import { useSession } from "./session";
import { applyEntryVoice } from "../voice/roomEnrollment";

const closedMessages = {
  access_lost: "채널을 볼 수 있는 권한이 바뀌어서 통화가 끝났어요.",
  channel_deleted: "채널이 지워져서 통화가 끝났어요.",
};

// 경로나 동의 객체 갱신은 연결 수명에 영향을 주지 않는다.
export function RoomRealtime() {
  const navigate = useNavigate();
  const client = useQueryClient();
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
  const entrySession = currentSession?.entry?.session;
  const micReady = useRoomCall(
    (s) => s.call?.connection === "connected" && s.call.micOn,
  );
  const aiConsent = currentSession?.entry?.consent.aiProcessing;
  useEffect(() => {
    if (!readyForCall || !micReady || !entrySession || !aiConsent) return;
    const controller = new AbortController();
    const timer = window.setTimeout(
      () => void applyEntryVoice(entrySession, controller.signal),
      0,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [entrySession, aiConsent, readyForCall, micReady]);
  const room = useRoom(
    currentSession?.freshHost ||
      currentSession?.freshVoice ||
      currentSession?.resumeTarget === "call"
      ? currentSession
      : null,
  );
  useEffect(() => {
    if (
      !readyForCall ||
      !room ||
      !currentSession?.entry ||
      useRoomSession.getState().leaving ||
      useSession.getState().current !== currentSession
    )
      return;
    // 재인증·경로 전환이나 수동 통화 종료 후에는 생성 직후의 동작을 반복하지 않는다.
    useSession.setState({
      current: {
        ...currentSession,
        freshHost: undefined,
        freshVoice: undefined,
        resumeTarget: undefined,
      },
    });
    if (currentSession.freshHost) {
      if (room.hostId !== room.myId) return;
      if (room.invite && !room.invite.code)
        void issueRoomCode(currentSession, null);
      // 초대 발급 실패와 통화 실패는 각자 재시도한다. 복귀 토큰은 실제 복귀에만 쓴다.
      if (!useRoomCall.getState().callAttempted)
        void joinRoomCall(currentSession, room);
    } else if (currentSession.freshVoice) {
      if (!useRoomCall.getState().callAttempted)
        void joinRoomCall(currentSession, room);
    } else {
      void joinRoomCall(currentSession, room, currentSession.livekitToken);
    }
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
    if (!left && current.voiceOrigin) {
      const { serverId, channelId } = current.voiceOrigin;
      useSession.setState({ current: null });
      if (!isClosingRoom())
        void navigate(channelPath(serverId, { type: "voice", channelId }), {
          replace: true,
          state: { expiredVoice: channelId },
        });
      return;
    }
    const call = import.meta.env.DEV ? read().invitedCall : null;
    const invited =
      call?.roomId === current.roomId &&
      call.participantId === current.participantId;
    // 새 방 화면의 숫자 초대는 시연용 통화 정보를 만들지 않는다.
    if (!left && !invited && !roomCode.safeParse(current.entryCode).success)
      return;
    if (import.meta.env.DEV && invited) move(null);
    useSession.setState({ current: null });
    if (isClosingRoom()) return;
    // 다른 기기에서 비밀번호를 바꿨다면 로그인도 끝났다. 회원 화면에 남지 않게 다시 확인한다.
    if (left && currentMember()) void checkAccount();
    // 아직 서버의 멤버이므로 서버에 그대로 두고 채널 자리에 이유를 보여 준다.
    if (state.channelClosed && current.voiceOrigin) {
      const { serverId, channelId } = current.voiceOrigin;
      void client.invalidateQueries({ queryKey: ["servers"] });
      void navigate(channelPath(serverId, { type: "voice", channelId }), {
        replace: true,
        state: { leftMessage: closedMessages[state.channelClosed] },
      });
      return;
    }
    if (left && !state.removedByHost && state.afterLeave && currentMember()) {
      openPartyEntry(navigate, state.afterLeave);
      return;
    }
    const leftMessage = left
      ? state.removedByHost
        ? "방장이 회원님을 내보냈어요."
        : state.channelClosed
          ? closedMessages[state.channelClosed]
          : "방에서 퇴장했어요."
      : undefined;
    void navigate(
      left && !state.removedByHost && !state.channelClosed
        ? "/screens/login"
        : "/screens/code",
      {
        replace: true,
        state: { roomAccessLost: !left, leftMessage },
      },
    );
    if (import.meta.env.DEV && leftMessage) notify(leftMessage);
  }, [ended, left, roomToken, navigate, client]);
  return null;
}
