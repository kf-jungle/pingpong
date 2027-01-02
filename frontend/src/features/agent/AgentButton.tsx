import { useEffect, useId, useRef } from "react";
import { createPortal, flushSync } from "react-dom";
import { Bot } from "lucide-react";
import { AgentPanel } from "./AgentPanel";
import {
  closeAgentWindow,
  openAgentWindow,
  useAgentWindow,
} from "./agentWindow";

/** AI 창을 여닫는 버튼과 그 창. 화면마다 하나만 둔다. */
export function AgentButton() {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const open = useAgentWindow((s) => s.open);
  // 다른 화면으로 가면 창을 닫는다.
  useEffect(() => closeAgentWindow, []);
  return (
    <>
      <button
        type="button"
        className="ai-toggle"
        ref={button}
        aria-label="AI"
        title="PingPong AI"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => (open ? closeAgentWindow() : openAgentWindow())}
      >
        <Bot size={18} aria-hidden="true" />
        <span>AI</span>
      </button>
      {/* 와이어프레임 공통 모양(.sc)이 섞이지 않게 body에 그린다. */}
      {open &&
        createPortal(
          <AgentPanel
            id={id}
            close={() => {
              flushSync(closeAgentWindow);
              button.current?.focus();
            }}
          />,
          document.body,
        )}
    </>
  );
}
