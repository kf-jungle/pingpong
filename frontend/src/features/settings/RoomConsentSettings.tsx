import notice from "../../../../contracts/examples/guest-consent-v6.json";
import { saveGuestTranscript } from "../onboarding/guestConsentApi";
import { useState } from "react";
import {
  type ConsentTarget,
  matchesRoomSession,
  useRoomConsentEntry,
  useSession,
} from "../room/session";
import { notify, read, update } from "../../app/store";
import type { RoomEntry } from "../onboarding/consent";
import { updateConsents } from "../onboarding/consentApi";
import { ApiError } from "../../shared/api/client";
import { stopRecording } from "../records/consent";

export function RoomConsentSettings({
  target = "call",
}: {
  target?: ConsentTarget;
}) {
  const current = useSession((s) => s.current);
  const entry = useRoomConsentEntry(target);
  const [failure, setFailure] = useState<{
    entry: RoomEntry;
    message: string;
  } | null>(null);
  const [pending, setPending] = useState<RoomEntry | null>(null);
  if (!entry) return null;
  const saving = pending === entry;
  const { consent, receiptId, session } = entry;
  const isCurrent = () =>
    session
      ? useSession.getState().current === current &&
        (current?.entry ?? read().roomEntry) === entry
      : read().roomEntry === entry && read().current !== null;
  const sameCall = () => {
    const { roomEntry, current: callId } = read();
    return (
      callId !== null &&
      (session && current
        ? matchesRoomSession(roomEntry, current)
        : roomEntry === entry)
    );
  };
  const toggle = async (button: HTMLButtonElement) => {
    if (saving || !isCurrent() || (target === "call" && !sameCall())) return;
    setFailure(null);
    setPending(entry);
    const next = { ...consent, transcript: !consent.transcript };
    try {
      let saved = next;
      if (session) saved = await updateConsents(session, next);
      else if (receiptId) await saveGuestTranscript(receiptId, next.transcript);
      else throw new ApiError("ROOM_TOKEN_INVALID", 401);
      if (!isCurrent()) return;
      const updated = { ...entry, consent: saved };
      if (session && current?.entry) {
        useSession.setState({ current: { ...current, entry: updated } });
      }
      // 저장을 기다리는 동안 기존 통화가 끝나거나 다른 방으로 바뀔 수 있다.
      if (target === "call" && !sameCall()) return;
      const call = read().roomEntry;
      if (call && sameCall()) {
        update({ roomEntry: { ...call, consent: saved } });
        if (!saved.transcript) stopRecording();
      }
      if (!button.isConnected) return;
      notify(
        session ? "동의를 변경했어요." : "이 방의 모의 동의를 변경했어요.",
      );
    } catch (error) {
      if (!isCurrent() || (target === "call" && !sameCall())) return;
      const code = error instanceof ApiError ? error.code : "";
      setFailure({
        entry,
        message:
          code === "CONSENT_REQUIRED"
            ? "서버의 필수 동의 조건을 확인해 주세요."
            : code === "ROOM_TOKEN_INVALID" || code === "NOT_FOUND"
              ? "입장 정보가 만료됐어요. 초대로 다시 입장해 주세요."
              : "동의를 저장하지 못했어요. 다시 시도해 주세요.",
      });
    } finally {
      setPending((previous) => (previous === entry ? null : previous));
    }
  };
  return (
    <div className="set">
      <div className="grow">
        <p>현재 방 대화 기록 동의{!session && " (시연)"}</p>
        <p className="mut">
          {session ? "동의를 철회하면 기록을 중지해요." : notice.transcript}
        </p>
        {failure?.entry === entry && <p role="alert">{failure.message}</p>}
        {!session && (
          <details className="guest-history">
            <summary>동의 이력 보관 안내 · 24시간</summary>
            <p>{notice.history}</p>
          </details>
        )}
      </div>
      <button
        className="btn"
        type="button"
        role="switch"
        aria-label="현재 방 대화 기록 동의"
        aria-checked={consent.transcript}
        disabled={saving}
        onClick={(e) => {
          e.stopPropagation();
          void toggle(e.currentTarget);
        }}
      >
        {saving ? "저장 중" : consent.transcript ? "동의함" : "동의 안 함"}
      </button>
    </div>
  );
}
