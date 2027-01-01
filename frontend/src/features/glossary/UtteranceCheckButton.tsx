import { useMutation } from "@tanstack/react-query";
import { MessageCircleQuestion } from "lucide-react";
import { useRoomSession } from "../room/roomSession";
import { useSession } from "../room/session";
import {
  reportErrorMessage,
  reportUtterance,
  utteranceExpired,
} from "./roomTerms";
import "./utteranceCheck.css";

/** 통역해서 들은 다른 사람의 자막 줄에 넣는다. 누르면 말한 사람에게 확인을 요청한다. */
export function UtteranceCheckButton({
  utteranceId,
  openGlossary,
}: {
  /** 자막의 발화 번호. 워커가 정한 값을 그대로 넘긴다. */
  utteranceId: string;
  /** 지난 말이면 방 용어집에서 직접 고치게 한다. */
  openGlossary: () => void;
}) {
  const session = useSession((s) => s.current);
  const lang = useRoomSession((s) => s.mySettings?.listenLang);
  const report = useMutation({
    networkMode: "always",
    mutationFn: (to: {
      session: NonNullable<typeof session>;
      lang: NonNullable<typeof lang>;
    }) => reportUtterance(to.session, utteranceId, to.lang),
  });
  if (!session || !lang) return null;
  const expired = utteranceExpired(report.error);
  return (
    <span className="cr-ui utterance-ask">
      {report.isSuccess ? (
        <span role="status">확인을 요청했어요</span>
      ) : expired ? (
        <button type="button" onClick={openGlossary}>
          용어집 열기
        </button>
      ) : (
        <button
          type="button"
          disabled={report.isPending}
          onClick={() => report.mutate({ session, lang })}
        >
          <MessageCircleQuestion size={15} aria-hidden="true" />
          {report.isPending ? "요청하는 중" : "통역 확인 요청"}
        </button>
      )}
      {report.isError && (
        <span role="alert">{reportErrorMessage(report.error)}</span>
      )}
    </span>
  );
}
