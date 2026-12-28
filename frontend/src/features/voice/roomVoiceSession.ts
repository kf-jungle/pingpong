import { z } from "zod";
import { useDemo } from "../../app/store";
import { changeRoomConsent, useSession } from "../room/session";
import { useRoomSession } from "../room/roomSession";

const sessionSchema = z.object({
  roomId: z.string().min(1),
  roomToken: z.string().min(1),
});
export const entrySchema = z.object({
  session: sessionSchema,
  consent: z.object({
    voiceEnrollment: z.boolean(),
    aiProcessing: z.boolean(),
    transcript: z.boolean(),
  }),
});

export type Entry = z.infer<typeof entrySchema>;
// 방 세션의 수명 동안에만 이 참여자에게 연결된 샘플을 기억한다.
const bound = new WeakMap<object, string | null>();

function activeEntry() {
  const state = useDemo.getState();
  if (!("roomEntry" in state)) return;
  const value = state.roomEntry;
  if (
    !value ||
    typeof value !== "object" ||
    !("session" in value) ||
    !value.session ||
    typeof value.session !== "object"
  )
    return;
  const entry = entrySchema.safeParse(value);
  if (entry.success)
    return { raw: value, session: value.session, data: entry.data };
}

export function syncConsent(
  roomToken: string,
  current: { id: string | null; voiceConsent: boolean },
) {
  const entry = activeEntry();
  if (!entry || entry.data.session.roomToken !== roomToken) return;
  bound.set(entry.session, current.id);
  if (entry.data.consent.voiceEnrollment === current.voiceConsent) return;
  useDemo.setState((s) => {
    if (
      !("roomEntry" in s) ||
      s.roomEntry !== entry.raw ||
      !s.roomEntry ||
      typeof s.roomEntry !== "object"
    )
      return s;
    return {
      ...s,
      roomEntry: {
        ...s.roomEntry,
        consent: {
          ...entry.data.consent,
          voiceEnrollment: current.voiceConsent,
        },
      },
    };
  });
}

// 실제 방에서는 대화 기록 동의와 같은 큐를 거쳐 전체 동의 저장과 순서가 뒤집히지 않게 한다.
export async function readOrChangeVoice<
  T extends { id: string | null; voiceConsent: boolean },
>(roomToken: string, request: () => Promise<T>): Promise<T> {
  const session = useSession.getState().current?.entry?.session;
  if (!session) {
    const result = await request();
    syncConsent(roomToken, result);
    return result;
  }
  if (session.roomToken !== roomToken)
    throw new DOMException("세션 변경", "AbortError");
  let result: T | undefined;
  const updated = await changeRoomConsent(
    session,
    "voiceEnrollment",
    async () => {
      const value = await request();
      result = value;
      return value.voiceConsent;
    },
  );
  if (!updated || !result) throw new DOMException("세션 변경", "AbortError");
  bound.set(session, result.id);
  if (!result.voiceConsent) useRoomSession.setState({ voiceCloneStatus: null });
  return result;
}

export function clearBoundConsent(id: string) {
  const session = useSession.getState().current?.entry?.session;
  if (session) {
    const room = useRoomSession.getState();
    if (
      bound.get(session) !== id &&
      !(
        room.myParticipantId === session.participantId &&
        room.voiceCloneStatus?.voiceSampleId === id
      )
    )
      return;
    bound.delete(session);
    useRoomSession.setState({ voiceCloneStatus: null });
    void changeRoomConsent(session, "voiceEnrollment", async () => false);
    return;
  }
  const entry = activeEntry();
  if (entry && bound.get(entry.session) === id)
    syncConsent(entry.data.session.roomToken, {
      id: null,
      voiceConsent: false,
    });
}
