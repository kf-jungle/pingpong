import { useDisplay } from "../../shared/display/language";
import { useState, type SyntheticEvent } from "react";
import { RoomDialog } from "../room/RoomDialog";
import { publicJoinError, type PublicServer } from "./publicServerApi";
import { RulesConsent } from "./RulesConsent";
import "./serverInvites.css";

/** 규칙이 있는 공개 서버에 들어가기 전에 여는 창. */
export function RulesDialog({
  server,
  rules,
  busy,
  error,
  close,
  change,
  join,
}: {
  server: PublicServer;
  rules: string;
  busy: boolean;
  error: unknown;
  close: () => void;
  /** 체크를 바꾸면 앞의 오류를 지운다. */
  change: () => void;
  join: () => void;
}) {
  const { t } = useDisplay();
  // 동의한 규칙의 번호. 그사이 규칙이 바뀌면 번호가 달라져 다시 동의해야 한다.
  const [agreed, setAgreed] = useState<number>();
  const ready = agreed === server.rulesVersion;
  // 들어가는 동안 닫으면 결과를 볼 수 없다.
  const leave = (event?: SyntheticEvent) => {
    if (busy) event?.preventDefault();
    else close();
  };
  return (
    <RoomDialog title={server.name} close={leave}>
      <div className="server-join">
        <RulesConsent
          rules={rules}
          agreed={ready}
          disabled={busy}
          onChange={(checked) => {
            change();
            setAgreed(checked ? server.rulesVersion : undefined);
          }}
        />
        <p>{t("나중에 멤버 관리에서 서버를 나갈 수 있어요.")}</p>
        {error != null && <p role="alert">{t(publicJoinError(error))}</p>}
        <button
          type="button"
          className="cr-primary"
          disabled={busy || !ready}
          onClick={join}
        >
          {busy ? t("들어가는 중…") : t("서버에 들어가기")}
        </button>
      </div>
    </RoomDialog>
  );
}
