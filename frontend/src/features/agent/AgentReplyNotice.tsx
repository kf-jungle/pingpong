import { useEffect, useState } from "react";
import { Bot } from "lucide-react";
import { useRoomSession } from "../room/roomSession";
import "./agentReply.css";

const SHOW_MS = 6000;
// 서버는 10초 뒤에 질문을 끝내고 알린다. 그 알림을 놓쳐도 질문이 계속 남지 않게 한다.
const ASK_MS = 12000;

/** 음성 명령의 질문과 결과를 명령한 사람에게만 잠깐 보여 준다. */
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
  const text = reply !== hidden && reply?.text;
  // 화면 낭독기가 나중에 들어온 글을 읽도록 자리는 늘 둔다.
  return (
    <div className="agent-reply-area" role="status">
      {text && (
        <p className="agent-reply">
          <Bot size={18} aria-hidden="true" />
          {text}
        </p>
      )}
    </div>
  );
}
