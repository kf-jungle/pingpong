import notice from "../../../../contracts/examples/guest-consent-v4.json";
import { saveGuestTranscript } from "../onboarding/guestConsentApi";
import { useState } from "react";
import { notify, read, update, useDemo } from "../../app/store";
import { updateConsents } from "../onboarding/consentApi";
import { ApiError } from "../../shared/api/client";
import { stopRecording } from "../records/consent";

export function RoomConsentSettings() {
  const entry = useDemo((s) => s.roomEntry);
  const [saving, setSaving] = useState(false);
  if (!entry) return null;
  const { consent, session, receiptId } = entry;
  const toggle = async () => {
    if (saving) return;
    setSaving(true);
    const next = { ...consent, transcript: !consent.transcript };
    try {
      let saved = next;
      if (session) saved = await updateConsents(session, next);
      else if (receiptId) await saveGuestTranscript(receiptId, next.transcript);
      else throw new ApiError("ROOM_TOKEN_INVALID", 401);
      if (read().roomEntry !== entry) return;
      update({ roomEntry: { ...entry, consent: saved } });
      if (!saved.transcript) stopRecording();
      notify(
        session ? "동의를 변경했어요." : "이 방의 모의 동의를 변경했어요.",
      );
    } catch (error) {
      if (read().roomEntry !== entry) return;
      const code = error instanceof ApiError ? error.code : "";
      notify(
        code === "CONSENT_REQUIRED"
          ? "서버의 필수 동의 조건을 확인해 주세요."
          : code === "ROOM_TOKEN_INVALID" || code === "NOT_FOUND"
            ? "입장 정보가 만료됐어요. 초대로 다시 입장해 주세요."
            : "동의를 저장하지 못했어요. 다시 시도해 주세요.",
      );
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className="set">
      <div className="grow">
        <p>현재 방 대화 기록 동의{!session && " (시연)"}</p>
        <p className="mut">
          {session ? "동의를 철회하면 기록을 중지해요." : notice.transcript}
        </p>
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
          void toggle();
        }}
      >
        {saving ? "저장 중" : consent.transcript ? "동의함" : "동의 안 함"}
      </button>
    </div>
  );
}
