import { create } from "zustand";
import type { AgentReply } from "../room/roomSchemas";
import { useSession } from "../room/session";

/** AI 창에서 마지막으로 보낸 글과 그 결과 */
export type Turn = {
  text: string;
  eventId: string;
  /** 질문에 답한 글이면 그 질문의 명령 ID */
  commandId: string | null;
} & (
  | { status: "waiting" }
  | { status: "answered"; reply: AgentReply }
  /** `before`는 보내지 못했을 때 방에 남아 있던 앞 명령의 결과 */
  | { status: "unsent"; before: AgentReply | null }
);

const closed = { open: false, turn: null };

export const useAgentWindow = create<{
  open: boolean;
  turn: Turn | null;
  /** 채팅 입력창에서 보낸 명령. 못 알아들은 까닭은 그 입력창에 적으므로 화면 아래 알림에서는 뺀다. */
  chatCommand: "sending" | { commandId: string } | null;
}>(() => ({ ...closed, chatCommand: null }));

export const setTurn = (turn: Turn) => useAgentWindow.setState({ turn });
export const openAgentWindow = (turn: Turn | null = null) =>
  useAgentWindow.setState({ open: true, turn });
export const closeAgentWindow = () => useAgentWindow.setState(closed);

// 방에 들어가거나 나가면 쓸 수 있는 명령이 달라지므로 앞의 글을 남기지 않는다.
useSession.subscribe(({ current }, { current: previous }) => {
  if (current?.roomToken !== previous?.roomToken)
    useAgentWindow.setState({ turn: null });
});
