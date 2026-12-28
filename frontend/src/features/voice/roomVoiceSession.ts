import type { RoomSession } from "../room/roomApi";
import { changeRoomConsent, useSession } from "../room/session";
import { useRoomSession } from "../room/roomSession";

const bound = new WeakMap<RoomSession, string | null>();

// 실제 방에서는 대화 기록 동의와 같은 큐를 거쳐 전체 동의 저장과 순서가 뒤집히지 않게 한다.
export async function readOrChangeVoice<
  T extends { id: string | null; voiceConsent: boolean },
>(
  session: RoomSession,
  request: () => Promise<T>,
  recheck?: () => Promise<T>,
): Promise<T> {
  let result: T | undefined;
  const updated = await changeRoomConsent(
    session,
    "voiceEnrollment",
    async () => {
      const value = await request();
      result = value;
      return value.voiceConsent;
    },
    recheck &&
      (async () => {
        const latest = await recheck();
        bound.set(session, latest.id);
        return latest.voiceConsent;
      }),
  );
  if (!updated || !result) throw new DOMException("세션 변경", "AbortError");
  bound.set(session, result.id);
  if (!result.voiceConsent) useRoomSession.setState({ voiceCloneStatus: null });
  return result;
}

export function clearBoundConsent(id: string) {
  const session = useSession.getState().current?.entry?.session;
  if (!session) return;
  const room = useRoomSession.getState();
  const latest =
    room.roomId === session.roomId &&
    room.myParticipantId === session.participantId
      ? room.voiceCloneStatus?.voiceSampleId
      : null;
  if ((bound.has(session) ? bound.get(session) : latest) !== id) return;
  bound.delete(session);
  useRoomSession.setState({ voiceCloneStatus: null });
  void changeRoomConsent(session, "voiceEnrollment", async () => false);
}
