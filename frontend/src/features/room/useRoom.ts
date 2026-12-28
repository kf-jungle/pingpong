import { useEffect } from "react";
import {
  useQuery,
  type Query,
  type QueryClient,
  type QueryFunction,
} from "@tanstack/react-query";
import { ApiError } from "../../shared/api/client";
import { roomDetails, type RoomSession } from "./roomApi";

import { useSession } from "./session";
import { connectRoomSession, disconnectRoomSession } from "./roomSession";
import type { RoomDetail } from "./roomSchemas";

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

// 권한 거절 응답의 본문이 깨져도 이전 참여자·초대 정보를 노출하지 않는다.
export function roomAccessLost(error: unknown): error is ApiError {
  return error instanceof ApiError && [401, 403, 404].includes(error.status);
}

// 최초 조회 실패로 데이터가 없으면 재조회 시작 시 error가 초기화되므로 쿼리별로 보관한다.
const accessErrors = new WeakMap<Query, ApiError>();

function roomQuery(session: RoomSession): QueryFunction<RoomDetail> {
  return async ({ client, queryKey, signal }) => {
    // StrictMode가 즉시 구독을 해제한 첫 조회는 서버에 보내지 않는다.
    await Promise.resolve();
    signal.throwIfAborted();
    const query = client.getQueryCache().find({ queryKey, exact: true });
    try {
      const detail = await roomDetails(session, signal);
      signal.throwIfAborted();
      if (query) accessErrors.delete(query);
      return detail;
    } catch (error) {
      signal.throwIfAborted();
      if (!query) throw error;
      if (roomAccessLost(error)) accessErrors.set(query, error);
      throw accessErrors.get(query) ?? error;
    }
  };
}

export function useRoom(session: RoomSession, { enabled = true } = {}) {
  const query = useQuery({
    queryKey: roomKey(session),
    enabled,
    select: roomView,
    queryFn: roomQuery(session),
    retry: false,
    // 같은 방 링크 확인 직후 화면이 바뀌면 방금 성공한 상세 조회를 재사용한다.
    staleTime: (query) => (query.state.status === "success" ? 1000 : 0),
    refetchInterval: (query) =>
      roomAccessLost(query.state.error) ? false : 5000,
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
    connectRoomSession({
      roomId,
      roomToken,
      fetchRoomDetail() {
        // 최초 인증은 화면의 진행 중인 조회 또는 방금 받은 응답을 공유하고, 재연결 시에는 다시 조회한다.
        const staleTime = firstSync ? 1000 : 0;
        firstSync = false;
        return client.fetchQuery({
          queryKey,
          queryFn: roomQuery(session),
          staleTime,
          gcTime: 0,
          retry: false,
        });
      },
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
