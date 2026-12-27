import { useDemo } from "../../app/store";
import { create } from "zustand";
import type { RoomEntry } from "../onboarding/consent";
import type { RoomSession } from "./roomApi";

// 방 토큰과 통화 토큰은 URL이나 브라우저 저장소에 남기지 않는다.
export const useSession = create<{
  current: (RoomSession & { entryCode?: string; entry?: RoomEntry }) | null;
}>(() => ({
  current: null,
}));

export type ConsentTarget = "call" | "room";

export function useRoomConsentEntry(target: ConsentTarget) {
  const current = useSession((s) => s.current);
  const call = useDemo((s) => (s.current === null ? null : s.roomEntry));
  // 개인정보 설정은 화면의 통화를 따르고, 실제 방의 설정 창만 별도 세션을 사용한다.
  if (target === "call") {
    if (!call?.session) return call?.receiptId ? call : null;
    if (!current || !matchesRoomSession(call, current)) return null;
  }
  if (!current) return null;
  const entry = current.entry ?? call;
  return matchesRoomSession(entry, current) ? entry : null;
}

export function matchesRoomSession(
  entry: RoomEntry | null,
  current: RoomSession,
) {
  return (
    entry?.session?.roomId === current.roomId &&
    entry.session.participantId === current.participantId &&
    entry.session.roomToken === current.roomToken
  );
}
