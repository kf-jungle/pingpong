import { useDisplay } from "../../shared/display/language";
import { useEffect, useState } from "react";
import { Bot } from "lucide-react";
import { endQuestion, useRoomSession } from "../room/roomSession";
import { useAgentWindow } from "./agentWindow";
import { ConfirmCard } from "./ConfirmCard";
import "./agentReply.css";

const SHOW_MS = 6000;
// 서버는 말로 물은 것은 10초, 글로 물은 것은 60초 뒤에 끝내고 알린다. 그 알림을 놓쳐도 질문이 계속 남지 않게 한다.
const ASK_MS = 62000;

/** 명령의 질문과 결과를 명령한 사람에게만 잠깐 보여 준다. */
export function AgentReplyNotice() {
  const { t } = useDisplay();
  // AI 창이 열려 있으면 그 창에 같은 내용이 나온다.
  const open = useAgentWindow((s) => s.open);
  const reply = useRoomSession((s) => s.agentReply);
  const asking = reply?.state === "clarifying";
  const [hidden, setHidden] = useState(reply);
  // 창에서 읽은 결과를 창을 닫은 뒤에 다시 띄우지 않는다. 질문은 답할 때까지 남긴다.
  if (open && !asking && reply !== hidden) setHidden(reply);
  useEffect(() => {
    if (!reply) return;
    const timer = asking
      ? setTimeout(() => endQuestion(reply.commandId), ASK_MS)
      : setTimeout(() => setHidden(reply), SHOW_MS);
    return () => clearTimeout(timer);
  }, [reply, asking]);

  const asked = useRoomSession((s) => s.agentConfirm);
  const { commandId, answered } = asked ?? {};
  useEffect(() => {
    if (!commandId) return;
    const timer = setTimeout(() => endQuestion(commandId), ASK_MS);
    return () => clearTimeout(timer);
  }, [commandId, answered]);

  const chatCommand = useAgentWindow((s) => s.chatCommand);
  const inChat =
    (reply?.code === "COMMAND_NOT_FOUND" ||
      reply?.code === "INVALID_REQUEST") &&
    (chatCommand === "sending" || chatCommand?.commandId === reply.commandId);
  const text = !open && !inChat && reply !== hidden && reply?.text;
  const confirm = open ? null : asked;
  return (
    <div className="agent-reply-area">
      {confirm && <ConfirmCard confirm={confirm} />}
      {/* 화면 낭독기가 나중에 들어온 글을 읽도록 자리는 늘 둔다. */}
      <div role="status">
        {text && (
          <p className="agent-reply">
            <Bot size={18} aria-hidden="true" />
            {t(text)}
          </p>
        )}
        {confirm && !confirm.answered && (
          <span className="sr-only">
            {t("답을 기다리는 확인 창이 있어요.")}
          </span>
        )}
      </div>
    </div>
  );
}
