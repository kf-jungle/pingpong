import type { RoomSession } from "../room/roomApi";
import { changeRoomConsent, setRoomConsent, useSession } from "../room/session";
import { useRoomSession } from "../room/roomSession";

const bound = new WeakMap<RoomSession, string | null>();
const deleted = new WeakMap<RoomSession, Set<string>>();

// 실제 방에서는 대화 기록 동의와 같은 큐를 거쳐 전체 동의 저장과 순서가 뒤집히지 않게 한다.
export async function readOrChangeVoice<
  T extends { id: string | null; voiceConsent: boolean },
>(
  session: RoomSession,
  request: () => Promise<T>,
  recheck?: () => Promise<T>,
): Promise<T> {
  const wasDeleted = (value: T) =>
    value.id !== null && deleted.get(session)?.has(value.id);
  function accept(value: T) {
    if (
      useSession.getState().current?.entry?.session !== session ||
      wasDeleted(value)
    )
      throw new DOMException("유효하지 않은 방 목소리", "AbortError");
    bound.set(session, value.id);
    if (!value.voiceConsent)
      useRoomSession.setState({ voiceCloneStatus: null });
    return value.voiceConsent;
  }
  let result: T | undefined;
  const updated = await changeRoomConsent(
    session,
    "voiceEnrollment",
    async () => {
      result = await request();
      // 저장이 끝나고 응답을 받기 전에 다른 탭에서 삭제한 경우 현재 상태를 다시 읽는다.
      if (
        wasDeleted(result) &&
        recheck &&
        useSession.getState().current?.entry?.session === session
      )
        result = await recheck();
      return accept(result);
    },
    recheck && (async () => accept(await recheck())),
  );
  if (!updated || !result) throw new DOMException("세션 변경", "AbortError");
  return result;
}

export function clearBoundConsent(id: string) {
  const session = useSession.getState().current?.entry?.session;
  if (!session) return;
  // 최초 연결 응답 전에는 아직 bound에 샘플 ID가 없다.
  const ids = deleted.get(session) ?? new Set<string>();
  ids.add(id);
  deleted.set(session, ids);
  const room = useRoomSession.getState();
  const latest =
    room.roomId === session.roomId &&
    room.myParticipantId === session.participantId
      ? room.voiceCloneStatus?.voiceSampleId
      : null;
  if (latest === id) useRoomSession.setState({ voiceCloneStatus: null });
  if ((bound.get(session) ?? latest) !== id) return;
  bound.set(session, null);
  setRoomConsent(session, "voiceEnrollment", false);
}
