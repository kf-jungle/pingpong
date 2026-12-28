import { useEffect } from "react";
import { useQuery, type QueryClient } from "@tanstack/react-query";
import { roomDetails, type RoomSession } from "./roomApi";

import { useSession } from "./session";
import { connectRoomSession, disconnectRoomSession } from "./roomSession";
import type { RoomDetail } from "./roomSchemas";
import { roomTermsKey } from "../glossary/roomTerms";

function roomView({
  room,
  myParticipantId,
  invite,
  participants,
  mySettings,
}: RoomDetail) {
  return {
    name: room.name,
    game: room.game,
    map: room.map,
    capacity: room.capacity,
    visibility: room.visibility,
    hostId: room.hostParticipantId,
    myId: myParticipantId,
    speakLang: mySettings.speakLang,
    listenLang: mySettings.listenLang,
    interpretationOn: mySettings.interpretationOn,
    invite: invite ? { url: invite.inviteUrl, code: invite.roomCode } : null,
    participants: participants.map((p) => ({
      id: p.participantId,
      nickname: p.nickname,
      speakLang: p.speakLang,
    })),
  };
}
export type Room = ReturnType<typeof roomView>;
// 방 토큰은 캐시 키에 노출하지 않고, 인증이 교체될 때만 조회를 분리한다.
let authVersion = 0;
useSession.subscribe(({ current }, previous) => {
  if (current?.roomToken !== previous.current?.roomToken) authVersion++;
});

export function roomKey(session: RoomSession) {
  return ["room", session.roomId, session.participantId, authVersion];
}

export function useRoom(session: RoomSession, { enabled = true } = {}) {
  const query = useQuery({
    queryKey: roomKey(session),
    enabled,
    select: roomView,
    queryFn: async ({ signal }) => {
      // StrictMode가 즉시 구독을 해제한 첫 조회는 서버에 보내지 않는다.
      await Promise.resolve();
      signal.throwIfAborted();
      return roomDetails(session, signal);
    },
    retry: false,
    // 같은 방 링크 확인 직후 화면이 바뀌면 방금 성공한 상세 조회를 재사용한다.
    staleTime: (query) => (query.state.status === "success" ? 1000 : 0),
    refetchInterval: (query) => (query.state.status === "error" ? false : 5000),
    gcTime: 0,
  });

  return { query };
}

// 방 화면과 홈을 오가거나 동의만 변경할 때는 같은 소켓을 유지한다.
export function useRoomConnection(client: QueryClient) {
  const roomId = useSession((s) => s.current?.roomId);
  const participantId = useSession((s) => s.current?.participantId);
  const roomToken = useSession((s) => s.current?.roomToken);
  useEffect(() => {
    const session = useSession.getState().current;
    if (
      !session ||
      session.roomId !== roomId ||
      session.participantId !== participantId ||
      session.roomToken !== roomToken
    )
      return;
    const queryKey = roomKey(session);
    let firstSync = true;
    const refreshTerms = () =>
      void client.invalidateQueries({ queryKey: roomTermsKey(roomId) });
    connectRoomSession({
      roomId,
      roomToken,
      fetchRoomDetail() {
        // 최초 인증은 화면의 진행 중인 조회 또는 방금 받은 응답을 공유하고, 재연결 시에는 다시 조회한다.
        const staleTime = firstSync ? 1000 : 0;
        // 끊긴 동안 바뀐 용어는 알림을 받지 못했으므로 다시 읽는다.
        if (!firstSync) refreshTerms();
        firstSync = false;
        return client.fetchQuery({
          queryKey,
          queryFn: ({ signal }) => roomDetails(session, signal),
          staleTime,
          gcTime: 0,
          retry: false,
        });
      },
      onGlossaryUpdated: refreshTerms,
      onParticipantJoined(participant) {
        const query = client.getQueryCache().find({ queryKey, exact: true });
        if (!query) return;
        function apply() {
          if (
            query?.state.status !== "success" ||
            client.getQueryCache().find({ queryKey, exact: true }) !== query
          )
            return;
          client.setQueryData<RoomDetail>(queryKey, (detail) => {
            if (
              !detail ||
              detail.myParticipantId !== participantId ||
              detail.participants.some(
                (p) => p.participantId === participant.participantId,
              )
            )
              return undefined;
            return {
              ...detail,
              participants: [...detail.participants, participant],
            };
          });
        }
        // 입장 직전에 시작된 조회 결과가 도착해도 새 참여자를 지우지 않는다.
        if (query.state.fetchStatus === "fetching")
          void query.promise?.then(apply, () => undefined);
        apply();
      },
    });
    return () => {
      disconnectRoomSession();
      client.removeQueries({ queryKey, exact: true });
    };
  }, [client, roomId, participantId, roomToken]);
}
