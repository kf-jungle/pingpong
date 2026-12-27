import { useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { roomDetails, type RoomSession } from "./roomApi";

export type Room = Awaited<ReturnType<typeof roomDetails>>;
export function roomKey(session: RoomSession) {
  return ["room", session.roomId, session.participantId];
}

export function useRoom(session: RoomSession, { enabled = true } = {}) {
  const failedSession = useRef<RoomSession | null>(null);
  const query = useQuery({
    queryKey: roomKey(session),
    enabled,
    queryFn: async ({ signal }) => {
      // StrictMode가 즉시 구독을 해제한 첫 조회는 서버에 보내지 않는다.
      await Promise.resolve();
      signal.throwIfAborted();
      try {
        return await roomDetails(session, signal);
      } catch (error) {
        if (!signal.aborted) failedSession.current = session;
        throw error;
      }
    },
    retry: false,
    // 같은 방 링크 확인 직후 화면이 바뀌면 방금 성공한 상세 조회를 재사용한다.
    staleTime: (query) => (query.state.status === "success" ? 1000 : 0),
    refetchInterval: (query) => (query.state.status === "error" ? false : 5000),
    gcTime: 0,
  });

  return { query, failedSession };
}
