import { useDisplay } from "../../shared/display/language";
import { useEnrollment } from "../voice/roomEnrollment";
import { reconnectRoomSession, useRoomSession } from "../room/roomSession";

/**
 * 실시간 방 WebSocket 연결·통역 장애·목소리 복제 상태를 새로고침 없이 통화 화면 상단에 알린다.
 * 시안(미연결) 상태에서는 아무것도 렌더링하지 않아 기존 화면에 영향을 주지 않는다.
 */
export function RoomStatusBanner() {
  const { t } = useDisplay();
  const enrolling = useEnrollment((state) => state.phase !== "idle");
  const {
    connectionState,
    authErrorCode,
    syncErrorCode,
    removedByHost,
    interpretationStatus,
    voiceCloneStatus,
  } = useRoomSession();

  if (connectionState === "idle" && authErrorCode === null && !removedByHost) {
    return null;
  }

  if (removedByHost) {
    return (
      <div className="ban red" role="alert">
        <span className="grow">
          {t("방장에 의해 통화방에서 퇴장되었습니다.")}
        </span>
      </div>
    );
  }

  if (authErrorCode === "ROOM_TOKEN_INVALID") {
    return (
      <div className="ban red" role="alert">
        <span className="grow">
          {t(
            "방 입장 정보가 만료되었거나 유효하지 않습니다. 초대 코드로 다시 입장해 주세요.",
          )}
        </span>
      </div>
    );
  }

  if (authErrorCode === "FORBIDDEN") {
    return (
      <div className="ban red" role="alert">
        <span className="grow">{t("이 통화방에 접근할 권한이 없습니다.")}</span>
      </div>
    );
  }

  if (authErrorCode === "INVALID_REQUEST") {
    return (
      <div className="ban red" role="alert">
        {t("방 연결 요청이 올바르지 않습니다. 다시 입장해 주세요.")}
      </div>
    );
  }

  if (connectionState === "reconnecting") {
    return (
      <div className="ban red" role="status">
        <span className="grow">
          {t(
            "연결이 끊겨 다시 연결하고 있습니다. 복구되면 방 상태를 자동으로 불러옵니다.",
          )}
        </span>
        <button
          className="btn pri"
          type="button"
          onClick={() => reconnectRoomSession()}
        >
          {t("직접 다시 연결")}
        </button>
      </div>
    );
  }

  if (syncErrorCode && connectionState === "connected") {
    return (
      <div className="ban red" role="alert">
        <span className="grow">
          {t("최신 방 정보를 불러오지 못했습니다.")}
          {interpretationStatus.state === "failed" && (
            <> {t("통역이 잠시 멈췄어요. 원음 통화는 계속할 수 있어요.")}</>
          )}
        </span>
        <button
          className="btn pri"
          type="button"
          onClick={() => reconnectRoomSession()}
        >
          {t("다시 연결")}
        </button>
      </div>
    );
  }

  if (interpretationStatus.state === "failed") {
    return (
      <div className="ban" role="alert">
        <span className="grow">
          {t("통역이 잠시 멈췄어요. 원음 통화는 계속할 수 있어요.")}
        </span>
      </div>
    );
  }

  if (voiceCloneStatus?.state === "collecting" && !enrolling) {
    return (
      <div className="ban" role="status">
        <span className="grow">
          {t(
            "목소리 복제를 준비 중이에요. 준비될 때까지 기본 목소리로 통역해요.",
          )}
        </span>
      </div>
    );
  }

  if (voiceCloneStatus?.state === "failed") {
    return (
      <div className="ban" role="status">
        <span className="grow">
          {t("목소리 복제에 실패해 화자별 기본 목소리로 통역됩니다.")}
        </span>
      </div>
    );
  }

  return null;
}
