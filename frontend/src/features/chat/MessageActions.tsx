import { useRef, useState } from "react";
import { Ellipsis } from "lucide-react";
import {
  draftFromMessage,
  emptyDraft,
  updateDraft,
  messageBody,
} from "./mentionDraft";
import { ApiError } from "../../shared/api/client";
import { changeMessage, type ChatMessage } from "./messageApi";

export function MessageActions({
  message,
  user,
  canEdit,
  names,
}: {
  message: ChatMessage;
  user: string;
  canEdit: boolean;
  names: ReadonlyMap<string, string>;
}) {
  const [mode, setMode] = useState<"menu" | "edit" | "delete" | null>(null);
  const [draft, setDraft] = useState(emptyDraft);
  const text = messageBody(draft);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const editing = mode === "edit";
  const disabled =
    busy ||
    (editing &&
      (!canEdit || !text || text.length > 4000 || text === message.text));
  function close() {
    setMode(null);
    setError("");
    requestAnimationFrame(() =>
      trigger.current?.focus({ preventScroll: true }),
    );
  }
  async function confirm() {
    if (disabled) return;
    setBusy(true);
    setError("");
    try {
      await changeMessage(user, message, mode === "edit" ? text : undefined);
      close();
    } catch (e) {
      setError(
        e instanceof ApiError && e.status === 403
          ? "이 작업을 할 권한이 없어요."
          : e instanceof ApiError && e.status === 404
            ? "이미 삭제된 메시지입니다."
            : "변경하지 못했어요. 다시 시도해 주세요.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div
      className="chat-actions"
      onKeyDown={(e) => {
        if (e.key === "Escape" && !busy && !e.nativeEvent.isComposing) {
          e.stopPropagation();
          close();
        }
      }}
      onBlur={(e) => {
        if (mode === "menu" && !e.currentTarget.contains(e.relatedTarget))
          setMode(null);
      }}
    >
      <button
        className="chat-more"
        ref={trigger}
        aria-label="메시지 작업"
        aria-expanded={!!mode}
        disabled={busy}
        onClick={() => (mode ? close() : setMode("menu"))}
      >
        <Ellipsis size={17} />
      </button>
      {mode === "menu" && (
        <div className="chat-choices">
          {canEdit && (
            <button
              onClick={() => {
                setDraft(draftFromMessage(message.text, names));
                setMode("edit");
              }}
            >
              수정
            </button>
          )}
          <button className="chat-danger" onClick={() => setMode("delete")}>
            삭제
          </button>
        </div>
      )}
      {(mode === "edit" || mode === "delete") && (
        <div
          className="chat-change"
          data-editing={editing || undefined}
          role="group"
          aria-label={mode === "edit" ? "메시지 수정" : "메시지 삭제"}
        >
          {mode === "edit" ? (
            <textarea
              aria-label="수정할 메시지"
              autoFocus
              rows={1}
              onFocus={(e) =>
                e.currentTarget
                  .closest(".chat-change")
                  ?.scrollIntoView({ block: "nearest" })
              }
              onKeyDown={(e) => {
                if (
                  e.key === "Enter" &&
                  !e.shiftKey &&
                  !e.nativeEvent.isComposing &&
                  e.keyCode !== 229
                ) {
                  e.preventDefault();
                  if (!e.repeat) void confirm();
                }
              }}
              maxLength={4000}
              value={draft.text}
              disabled={busy}
              onChange={(e) =>
                setDraft(
                  updateDraft(draft, e.target.value, e.target.selectionStart),
                )
              }
            />
          ) : (
            <p>이 메시지를 삭제할까요? 대화에서 바로 사라집니다.</p>
          )}
          {mode === "edit" && text.length > 4000 && (
            <p role="alert">4,000자 이내로 입력해 주세요.</p>
          )}
          {error && <p role="alert">{error}</p>}
          <div className="chat-change-controls">
            {editing && <span aria-hidden="true">Esc로</span>}
            <button disabled={busy} onClick={close}>
              취소
            </button>
            {editing && <span aria-hidden="true">· Enter로</span>}
            <button
              className={mode === "delete" ? "chat-danger" : "chat-save"}
              disabled={disabled}
              onClick={() => void confirm()}
            >
              {editing ? (busy ? "저장 중…" : "저장") : "삭제 확인"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
