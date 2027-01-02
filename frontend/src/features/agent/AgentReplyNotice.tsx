import { useEffect, useState } from "react";
import { Bot } from "lucide-react";
import { useRoomSession } from "../room/roomSession";
import { useAgentWindow } from "./agentWindow";
import { ConfirmCard } from "./ConfirmCard";
import "./agentReply.css";

const SHOW_MS = 6000;
// 서버는 말로 물은 것은 10초, 글로 물은 것은 60초 뒤에 끝내고 알린다. 그 알림을 놓쳐도 질문이 계속 남지 않게 한다.
const ASK_MS = 62000;

/** 명령의 질문과 결과를 명령한 사람에게만 잠깐 보여 준다. */
export function AgentReplyNotice() {
  const reply = useRoomSession((s) => s.agentReply);
  const [hidden, setHidden] = useState(reply);
  useEffect(() => {
    if (!reply) return;
    const timer = setTimeout(
      () => setHidden(reply),
      reply.state === "clarifying" ? ASK_MS : SHOW_MS,
    );
    return () => clearTimeout(timer);
  }, [reply]);

  const asked = useRoomSession((s) => s.agentConfirm);
  const [hiddenId, setHiddenId] = useState<string>();
  const { commandId, answered } = asked ?? {};
  useEffect(() => {
    if (!commandId) return;
    const timer = setTimeout(() => setHiddenId(commandId), ASK_MS);
    return () => clearTimeout(timer);
  }, [commandId, answered]);

  // AI 창이 열려 있으면 그 창에 같은 내용이 나온다.
  const open = useAgentWindow((s) => s.open);
  const chatCommand = useAgentWindow((s) => s.chatCommand);
  const inChat =
    (reply?.code === "COMMAND_NOT_FOUND" ||
      reply?.code === "INVALID_REQUEST") &&
    (chatCommand === "sending" || chatCommand?.commandId === reply.commandId);
  const text = !open && !inChat && reply !== hidden && reply?.text;
  const confirm = open || asked?.commandId === hiddenId ? null : asked;
  return (
    <div className="agent-reply-area">
      {confirm && <ConfirmCard confirm={confirm} />}
      {/* 화면 낭독기가 나중에 들어온 글을 읽도록 자리는 늘 둔다. */}
      <div role="status">
        {text && (
          <p className="agent-reply">
            <Bot size={18} aria-hidden="true" />
            {text}
          </p>
        )}
        {confirm && !confirm.answered && (
          <span className="sr-only">답을 기다리는 확인 창이 있어요.</span>
        )}
      </div>
    </div>
  );
}
