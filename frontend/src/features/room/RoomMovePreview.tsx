import { useDisplay } from "../../shared/display/language";
import { useState } from "react";
import { RoomDialog } from "./RoomDialog";

export function RoomMovePreview({
  currentRoom,
  action,
  close,
  returnToRoom,
}: {
  currentRoom: string;
  action: "create" | "join";
  close: () => void;
  returnToRoom: () => void;
}) {
  const { t } = useDisplay();
  const [failed, setFailed] = useState(false);
  const destination = action === "create" ? "주말 스쿼드" : "새벽 듀오";
  return (
    <RoomDialog
      title={failed ? t("방 이동 실패") : t("방 이동 확인")}
      close={close}
    >
      {failed ? (
        <>
          <p role="alert">
            ‘{destination}
            {t("’ 방으로 이동하지 못했어요.")}
          </p>
          <p>
            {t("현재 방 ‘")}
            {currentRoom}
            {t("’의 참여 상태와 통화 설정은 그대로예요.")}
          </p>
          <small>{t("시연 결과예요. 실제 방은 변경되지 않았어요.")}</small>
          <button type="button" className="cr-primary" onClick={returnToRoom}>
            {t("현재 방으로 돌아가기")}
          </button>
        </>
      ) : (
        <>
          <p>
            {t("현재 ‘")}
            {currentRoom}
            {t("’ 방에 참여 중이에요.")}
          </p>
          <strong>
            {action === "create"
              ? t("새 방 ‘{0}’을 만들고 이동할까요?", destination)
              : t("‘{0}’ 방에 입장할까요?", destination)}
          </strong>
          <small>
            {t(
              "‘이동하기’를 누르면 이동에 실패하는 상황을 시연해요. 실제 방을 만들거나 옮기지 않아요.",
            )}
          </small>
          <footer className="cr-actions">
            <button type="button" onClick={close}>
              {t("취소")}
            </button>
            <button
              type="button"
              className="cr-primary"
              onClick={() => setFailed(true)}
            >
              {t("이동하기")}
            </button>
          </footer>
        </>
      )}
    </RoomDialog>
  );
}
