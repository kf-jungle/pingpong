import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { RoomDialog } from "../room/RoomDialog";
import { accountError, currentMember, updateMember } from "./account";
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
  // 다른 탭에서 계정을 바꿨으면 이 안내를 읽지 않은 회원의 동의를 켜지 않는다.
  const [reader] = useState(() => currentMember()?.userId);
  const save = useMutation({
    mutationFn: () =>
      updateMember({ aiProcessing: true, expectedUserId: reader }),
    networkMode: "always",
  });
  return (
    <RoomDialog title="AI 처리 동의 필요" close={close}>
      <dl className="ai-consent">
        <dt>OpenAI로 전송</dt>
        <dd>
          적은 글, 방 이름, 게임 정보, 다른 언어를 쓰는 사람이 연 채팅과 그 앞뒤
          글, 통역 확인을 요청한 말, 음성 명령과 방 참여자의 닉네임과 별명
        </dd>
        <dt>함께 켜지는 동의</dt>
        <dd>음성 사용 및 AI 통역 처리</dd>
      </dl>
      <details className="ai-consent-all">
        <summary>동의 내용 전체 보기</summary>
        <NoticeText paragraphs={accountNotice.ai} />
      </details>
      {save.isError && <p role="alert">{accountError(save.error)}</p>}
      <footer className="cr-actions">
        <button type="button" onClick={close}>
          취소
        </button>
        <button
          type="button"
          className="cr-primary"
          disabled={save.isPending}
          // 창을 닫으면 이 콜백은 불리지 않는다. 취소한 뒤에 글을 보내지 않는다.
          onClick={() => save.mutate(undefined, { onSuccess: onAgreed })}
        >
          {save.isPending ? "저장 중" : "동의하고 계속하기"}
        </button>
      </footer>
    </RoomDialog>
  );
}
