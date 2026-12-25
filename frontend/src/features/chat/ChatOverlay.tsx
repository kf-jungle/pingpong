import { useState } from "react";
import { notify } from "../../app/store";
import { UploadTray } from "./UploadTray";
import { ScheduleDialog } from "./ScheduleScreen";

export type ChatTool =
  | { kind: "upload" | "schedule"; draft: string }
  | { kind: "search"; messages: string[] };

export function ChatOverlay({
  tool,
  close,
}: {
  tool: ChatTool;
  close: () => void;
}) {
  const [query, setQuery] = useState("");
  const results =
    tool.kind === "search"
      ? tool.messages.filter((text) =>
          text.toLowerCase().includes(query.trim().toLowerCase()),
        )
      : [];
  return (
    <div
      className="chat-overlay"
      onClick={(e) => {
        e.stopPropagation();
        if (!(e.target instanceof Element)) return;
        const button = e.target.closest("button");
        if (button?.dataset.pp === "send-files") {
          notify("첨부 파일 전송 시연을 마쳤어요.");
          close();
        }
        if (button?.hasAttribute("data-return") || e.target.matches(".scrim"))
          close();
      }}
    >
      {tool.kind === "schedule" ? (
        <ScheduleDialog draft={tool.draft} />
      ) : (
        <div className="scrim dv-mid">
          <section
            className="dlg t-r"
            role="dialog"
            aria-modal
            aria-label={tool.kind === "upload" ? "파일 첨부" : "메시지 검색"}
          >
            {tool.kind === "upload" ? (
              <div className="dlg-b">
                <UploadTray />
              </div>
            ) : (
              <>
                <header className="dlg-h">
                  <h2 className="grow">이 대화에서 검색</h2>
                  <button type="button" data-return="" aria-label="검색 닫기">
                    닫기
                  </button>
                </header>
                <div className="dlg-b">
                  <input
                    autoFocus
                    className="rev-input"
                    type="search"
                    aria-label="검색어"
                    value={query}
                    placeholder="메시지 검색"
                    onChange={(e) => setQuery(e.target.value)}
                  />
                  {query.trim() && (
                    <div role="status">
                      <p>{results.length}개 결과</p>
                      {results.map((text, i) => (
                        <p key={i}>{text}</p>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
