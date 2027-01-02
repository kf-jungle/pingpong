import { useDisplay } from "../../shared/display/language";
import { partyListPath } from "../party/partyNavigation";
import { useLayoutEffect, useRef } from "react";
import { useLocation, useNavigate } from "react-router";
import type { ApiError } from "../../shared/api/client";
import { useInvitation } from "../onboarding/invitation";
import { clearDeniedInvite } from "./entryWarning";
import { RoomDialog } from "./RoomDialog";
import { roomError } from "./roomApi";

export function ReentryDenied({
  code,
  error,
}: {
  code: string;
  error: ApiError;
}) {
  const { t } = useDisplay();
  const navigate = useNavigate();
  const { state } = useLocation();
  const cleanup = useRef<{ code: string; done: Promise<void> } | null>(null);
  useLayoutEffect(() => {
    // 브라우저 뒤로 가기는 닫기 버튼을 거치지 않으므로 거절을 표시할 때 정리한다.
    if (cleanup.current?.code !== code)
      cleanup.current = { code, done: clearDeniedInvite(code) };
  }, [code]);

  async function returnHome() {
    await cleanup.current?.done;
    if (useInvitation.getState().pending?.code === code)
      useInvitation.setState({ pending: null });
    void navigate(partyListPath(state?.partySearch), {
      replace: true,
      state: { partySearch: state?.partySearch },
    });
  }
  return (
    <RoomDialog title={t("이 방에 입장할 수 없어요")} close={returnHome}>
      <p>{t(roomError(error))}</p>
      <button type="button" className="cr-primary" onClick={returnHome}>
        {t("확인")}
      </button>
    </RoomDialog>
  );
}
