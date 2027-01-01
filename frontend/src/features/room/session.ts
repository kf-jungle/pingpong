import { read, useDemo } from "../../app/store";
import { create } from "zustand";
import type { Consent, RoomEntry } from "../onboarding/consent";
import type { RoomSession } from "./roomApi";

// 복귀한 사용자는 현재 동의만 받는다. 최초 약관 동의나 영수증을 새로 만들지 않는다.
export type ConsentEntry = Pick<RoomEntry, "consent" | "session"> & {
  receiptId?: string;
};

// 방 토큰과 통화 토큰은 URL이나 브라우저 저장소에 남기지 않는다.
export const useSession = create<{
  current:
    | (RoomSession & {
        entryCode?: string;
        freshHost?: boolean;
        freshVoice?: boolean;
        voiceOrigin?: { serverId: string; channelId: string };
        entry?: RoomEntry | ConsentEntry;
        resumeTarget?: "room" | "call";
        sessionVersion?: number;
      })
    | null;
}>(() => ({
  current: null,
}));

export type ConsentTarget = "call" | "room";

type Current = ReturnType<typeof useSession.getState>["current"];
type InvitedCall = ReturnType<typeof read>["invitedCall"];

function roomEntry(current: Current) {
  const entry = current?.entry;
  if (
    !entry?.session ||
    !current ||
    entry.session.roomId !== current.roomId ||
    entry.session.participantId !== current.participantId ||
    entry.session.roomToken !== current.roomToken
  )
    return null;
  return entry;
}

function invitedEntry(current: Current, call: InvitedCall) {
  return current &&
    call &&
    call.roomId === current.roomId &&
    call.participantId === current.participantId
    ? roomEntry(current)
    : null;
}

function useDemoEntry() {
  return useDemo((s) =>
    s.current === null ? null : (s.invitedCall ?? s.roomEntry),
  );
}
const useCallEntry = import.meta.env.DEV ? useDemoEntry : () => null;

export function useRoomConsentEntry(
  target: ConsentTarget,
): ConsentEntry | null {
  const current = useSession((s) => s.current);
  const call = useCallEntry();
  if (target === "room") return roomEntry(current);
  if (!call) return null;
  if ("roomId" in call) return invitedEntry(current, call);
  return call.receiptId ? call : null;
}

export function callConsentEntry() {
  if (!import.meta.env.DEV) return null;
  const { current, invitedCall, roomEntry } = read();
  if (current === null) return null;
  return invitedCall
    ? invitedEntry(useSession.getState().current, invitedCall)
    : roomEntry;
}

// R029는 모든 동의 항목을 보내므로, 직전 작업이 끝난 뒤 최신 값으로 요청을 만든다.
type Session = NonNullable<RoomEntry["session"]>;
const changes = new WeakMap<Session, Promise<ConsentEntry | null>>();
const unconfirmedVoice = new WeakMap<Session, () => Promise<boolean>>();

// 저장을 기다리는 동안 다른 탭에서 철회된 항목을 이전 값으로 덮어쓰지 않는다.
export function setRoomConsent(
  session: Session,
  field: "voiceEnrollment" | "transcript",
  value: boolean,
) {
  const current = useSession.getState().current;
  const entry = roomEntry(current);
  if (!current || entry?.session !== session) return null;
  const updated = {
    ...entry,
    consent: { ...entry.consent, [field]: value },
  };
  useSession.setState({ current: { ...current, entry: updated } });
  return updated;
}

export async function changeRoomConsent(
  session: Session,
  field: "voiceEnrollment" | "transcript",
  save: (latest: Readonly<Consent>) => Promise<boolean>,
  recheckVoice?: () => Promise<boolean>,
) {
  const previous = changes.get(session);
  const change = async () => {
    let entry = roomEntry(useSession.getState().current);
    if (entry?.session !== session) return null;
    // PUT 응답을 잃은 경우에는 목소리 동의를 확인하기 전까지 전체 동의를 보내지 않는다.
    const confirm = unconfirmedVoice.get(session);
    if (field === "transcript" && confirm) {
      entry = setRoomConsent(session, "voiceEnrollment", await confirm());
      if (!entry) return null;
    }
    if (recheckVoice) unconfirmedVoice.set(session, recheckVoice);
    const value = await save(entry.consent);
    unconfirmedVoice.delete(session);
    return setRoomConsent(session, field, value);
  };
  // 선행 실패는 해당 호출자에게 전달하고 다음 항목은 최신 상태에서 다시 시작한다.
  const result = (previous ?? Promise.resolve()).then(change, change);
  changes.set(session, result);
  try {
    return await result;
  } finally {
    if (changes.get(session) === result) changes.delete(session);
  }
}
