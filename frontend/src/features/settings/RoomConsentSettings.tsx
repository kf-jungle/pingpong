import { useDisplay } from "../../shared/display/language";
import notice from "../../../../contracts/examples/guest-consent-v6.json";
import { useState } from "react";
import {
  type ConsentEntry,
  type ConsentTarget,
  callConsentEntry,
  changeRoomConsent,
  useRoomConsentEntry,
  useSession,
} from "../room/session";
import { notify, read, update } from "../../app/store";
import { updateConsents } from "../onboarding/consentApi";
import { ApiError } from "../../shared/api/client";
import { stopRecording } from "../records/consent";

// 같은 방의 목소리 동의가 갱신돼도 입장 세션은 유지된다.
function sameEntry(a: ConsentEntry | null | undefined, b: ConsentEntry) {
  return a === b || (!!b.session && a?.session === b.session);
}

export function RoomConsentSettings({
  target = "call",
}: {
  target?: ConsentTarget;
}) {
  const { t } = useDisplay();
  const entry = useRoomConsentEntry(target);
  const [failure, setFailure] = useState<{
    entry: ConsentEntry;
    message: string;
  } | null>(null);
  const [saved, setSaved] = useState<ConsentEntry | null>(null);
  const [pending, setPending] = useState<ConsentEntry | null>(null);
  if (!entry) return null;
  const saving = sameEntry(pending, entry);
  const { consent, receiptId, session } = entry;
  const isCurrent = () =>
    sameEntry(
      target === "call"
        ? callConsentEntry()
        : useSession.getState().current?.entry,
      entry,
    );
  const toggle = async (button: HTMLButtonElement) => {
    if (saving || !isCurrent()) return;
    setFailure(null);
    setSaved(null);
    setPending(entry);
    const transcript = !consent.transcript;
    try {
      if (session) {
        const updated = await changeRoomConsent(
          session,
          "transcript",
          async (latest) =>
            (await updateConsents(session, { ...latest, transcript }))
              .transcript,
        );
        if (!updated) return;
        if (
          import.meta.env.DEV &&
          callConsentEntry() === updated &&
          !transcript
        )
          stopRecording();
        if (target === "call" && callConsentEntry() !== updated) return;
      } else if (import.meta.env.DEV && receiptId) {
        const { saveGuestTranscript } =
          await import("../onboarding/guestConsentApi");
        await saveGuestTranscript(receiptId, transcript);
        const demo = read().roomEntry;
        if (!demo || demo !== entry || !isCurrent()) return;
        update({ roomEntry: { ...demo, consent: { ...consent, transcript } } });
        if (!transcript) stopRecording();
      } else throw new ApiError("ROOM_TOKEN_INVALID", 401);
      if (!button.isConnected) return;
      if (!import.meta.env.DEV) {
        setSaved(entry);
        return;
      }
      notify(
        session ? "동의를 변경했어요." : "이 방의 모의 동의를 변경했어요.",
      );
    } catch (error) {
      if (!isCurrent()) return;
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
        <p>
          {t("현재 방 대화 기록 동의")}
          {import.meta.env.DEV && !session && " " + t("(시연)")}
        </p>
        <p className="mut">
          {import.meta.env.DEV && !session
            ? notice.transcript
            : t("동의를 철회하면 기록을 중지해요.")}
        </p>
        {failure && sameEntry(failure.entry, entry) && (
          <p role="alert">{t(failure.message)}</p>
        )}
        {saved && sameEntry(saved, entry) && (
          <p role="status">{t("동의를 변경했어요.")}</p>
        )}
        {import.meta.env.DEV && !session && (
          <details className="guest-history">
            <summary>{t("동의 이력 보관 안내 · 24시간")}</summary>
            <p>{t(notice.history)}</p>
          </details>
        )}
      </div>
      <button
        className="btn"
        type="button"
        role="switch"
        aria-label={t("현재 방 대화 기록 동의")}
        aria-checked={consent.transcript}
        disabled={saving}
        onClick={(e) => {
          e.stopPropagation();
          void toggle(e.currentTarget);
        }}
      >
        {saving
          ? t("저장 중")
          : consent.transcript
            ? t("동의함")
            : t("동의 안 함")}
      </button>
    </div>
  );
}
