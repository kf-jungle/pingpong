import { useDisplay } from "../../shared/display/language";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ApiError } from "../../shared/api/client";
import { useMember } from "../account/account";
import { roomEntryNotice } from "../onboarding/roomEntryNotice";
import { RoomDialog } from "../room/RoomDialog";
import { AvailableRoom, ElsewhereCheck } from "../room/RoomRecovery";
import { entryWarning, needsConfirmation } from "../room/entryWarning";
import {
  inRoomElsewhere,
  roomEntryError,
  type VoiceTarget,
} from "../room/roomApi";
import { savedLanguages } from "../room/savedLanguages";
import { entryKey, useRoomEntry } from "../room/useRoomEntry";

// 사용자가 입장을 눌렀을 때만 마운트한다. 채널 조회나 새로고침은 입장 요청이 아니다.
export function VoiceEntry({
  target,
  close,
}: {
  target: VoiceTarget;
  close: () => void;
}) {
  const { t } = useDisplay();
  const member = useMember();
  const [openedBy] = useState(member?.userId);
  const client = useQueryClient();
  const enter = useRoomEntry();
  const started = useRef(false);
  const consent = member?.aiProcessing !== true;
  const uncertain = needsConfirmation("join");
  function submit(confirmed: boolean) {
    if (
      !member ||
      member.userId !== openedBy ||
      client.isMutating({ mutationKey: entryKey }) ||
      (!confirmed && (consent || uncertain))
    )
      return;
    const local = savedLanguages();
    const form = new FormData();
    form.set("nickname", member.nickname);
    form.set("speak_lang", member.speakLang ?? local.speakLang);
    form.set("listen_lang", member.listenLang ?? local.listenLang);
    form.set("terms_accepted", "on");
    form.set("ai_processing", "on");
    enter.mutate({
      form,
      voice: { ...target, openedBy: member.userId },
      unconfirmed: uncertain,
      consentConfirmed: confirmed && consent,
    });
  }
  const start = useEffectEvent(() => submit(false));
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    start();
  }, []);
  if (enter.isPending)
    return <p role="status">{t("음성방에 연결하고 있어요…")}</p>;
  if (member && member.userId !== openedBy)
    return (
      <RoomDialog title={t("계정이 변경됐어요")} close={close}>
        <p role="alert">
          {t("현재 계정을 확인하고 음성 채널을 다시 선택해 주세요.")}
        </p>
        <footer className="cr-actions">
          <button type="button" onClick={close}>
            {t("확인")}
          </button>
        </footer>
      </RoomDialog>
    );
  if (!member || (!consent && !uncertain && !enter.isError)) return null;
  const changed =
    enter.error instanceof ApiError &&
    enter.error.code === "ROOM_SESSION_CHANGED";
  return (
    <RoomDialog
      title={consent ? t("음성 사용 동의") : t("음성방 입장 확인")}
      close={close}
    >
      {consent && (
        <>
          <p>{t(roomEntryNotice.speech)}</p>
          <p>{t(roomEntryNotice.call_text)}</p>
          <p>{t(roomEntryNotice.voice_command)}</p>
          <details className="voice-terms">
            <summary>{t("음성 및 통역 처리 안내")}</summary>
            <p>{t(roomEntryNotice.translation)}</p>
            <p>{t(roomEntryNotice.additional_transfer)}</p>
            <p>{t(roomEntryNotice.ai_text)}</p>
            <p>{t(roomEntryNotice.history)}</p>
          </details>
        </>
      )}
      {uncertain && <p role="alert">{t(entryWarning.join)}</p>}
      {enter.isError && (
        <p role="alert">
          {changed
            ? t(
                "모집이 마감됐거나 음성방이 바뀌었어요. 목록을 다시 확인해 주세요.",
              )
            : t(roomEntryError(enter.error))}
        </p>
      )}
      {enter.error instanceof ApiError &&
        (enter.error.code === "FORBIDDEN" || inRoomElsewhere(enter.error)) && (
          <AvailableRoom />
        )}
      <footer className="cr-actions">
        <button type="button" onClick={close}>
          {changed ? t("확인") : t("취소")}
        </button>
        {inRoomElsewhere(enter.error) ? (
          <ElsewhereCheck onLeft={close} />
        ) : (
          !changed && (
            <button
              className="cr-primary"
              type="button"
              onClick={() => submit(true)}
            >
              {consent ? t("동의하고 입장") : t("다시 입장하기")}
            </button>
          )
        )}
      </footer>
    </RoomDialog>
  );
}
