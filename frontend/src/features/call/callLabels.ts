import type { CallState } from "./liveCall";

export const connectionLabels: Record<CallState["connection"], string> = {
  disconnected: "연결 안 됨",
  connecting: "연결 중",
  connected: "연결됨",
  reconnecting: "다시 연결 중",
  signalReconnecting: "다시 연결 중",
};

export const interpretationLabels: Record<CallState["interpretation"], string> =
  {
    ok: "통역음을 듣고 있어요.",
    preparing: "통역을 준비하고 있어요. 그동안 원음이 들려요.",
    failed: "통역이 안 돼서 원음을 들려주고 있어요. 통화는 이어져요.",
    off: "원음을 듣고 있어요.",
  };
