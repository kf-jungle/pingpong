import { useDisplay } from "../../shared/display/language";
import { useMutation } from "@tanstack/react-query";
import { RoomDialog } from "../room/RoomDialog";
import { accountError, updateMember } from "./account";
import { accountNotice } from "./accountNotice";
import { NoticeText } from "./ConsentNotice";

/** AI 처리 동의를 끈 회원이 AI 기능을 쓰려고 할 때 띄운다. 동의하면 하려던 일을 onAgreed 로 이어서 한다. */
export function AiConsentDialog({
  close,
  onAgreed,
}: {
  close: () => void;
  onAgreed: () => void;
}) {
  const { t } = useDisplay();
  const save = useMutation({
    mutationFn: () => updateMember({ aiProcessing: true }),
    networkMode: "always",
  });
  return (
    <RoomDialog title={t("AI 처리 동의 필요")} close={close}>
      <dl className="ai-consent">
        <dt>{t("OpenAI로 전송")}</dt>
        <dd>
          {t(
            "적은 글, 방 이름, 게임 정보, 통역 확인을 요청한 말, 음성 명령과 방 참여자의 닉네임과 별명",
          )}
        </dd>
        <dt>{t("함께 켜지는 동의")}</dt>
        <dd>{t("음성 사용 및 AI 통역 처리")}</dd>
      </dl>
      <details className="ai-consent-all">
        <summary>{t("동의 내용 전체 보기")}</summary>
        <NoticeText paragraphs={accountNotice.ai} />
      </details>
      {save.isError && <p role="alert">{t(accountError(save.error))}</p>}
      <footer className="cr-actions">
        <button type="button" onClick={close}>
          {t("취소")}
        </button>
        <button
          type="button"
          className="cr-primary"
          disabled={save.isPending}
          // 창을 닫으면 이 콜백은 불리지 않는다. 취소한 뒤에 글을 보내지 않는다.
          onClick={() => save.mutate(undefined, { onSuccess: onAgreed })}
        >
          {save.isPending ? t("저장 중") : t("동의하고 계속하기")}
        </button>
      </footer>
    </RoomDialog>
  );
}
