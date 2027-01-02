import { useLayoutEffect, useRef, useState } from "react";
import { Ellipsis, Flag, Pencil, Trash2 } from "lucide-react";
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
  canDelete,
  onReport,
  names,
}: {
  message: ChatMessage;
  user: string;
  canEdit: boolean;
  canDelete: boolean;
  onReport?: () => void;
  names: ReadonlyMap<string, string>;
}) {
  const [mode, setMode] = useState<"menu" | "edit" | "delete" | null>(null);
  const [draft, setDraft] = useState(emptyDraft);
  const text = messageBody(draft);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const choices = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const menu = choices.current;
    const button = trigger.current;
    const list = button?.closest(".chat-timeline");
    if (!menu || !button || !list) return;
    const bounds = list.getBoundingClientRect();
    const rect = button.getBoundingClientRect();
    if (
      bounds.bottom - rect.bottom < menu.offsetHeight + 8 &&
      rect.top - bounds.top > bounds.bottom - rect.bottom
    )
      menu.dataset.above = "true";
    const dismiss = (e: Event) => {
      // 카드 도착·편집 완료로 목록 높이가 변해도 현재 보이는 메뉴는 유지한다.
      if (e.type === "scroll") {
        const item = button.getBoundingClientRect();
        const viewport = list.getBoundingClientRect();
        if (item.bottom > viewport.top && item.top < viewport.bottom) return;
      }
      if (!button.parentElement?.contains(e.target as Node)) setMode(null);
    };
    document.addEventListener("pointerdown", dismiss);
    list.addEventListener("scroll", dismiss);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      list.removeEventListener("scroll", dismiss);
    };
  }, [mode]);
  const editing = mode === "edit";
  const disabled =
    busy ||
    (mode === "delete" && !canDelete) ||
    (editing &&
      (!canEdit || !text || text.length > 4000 || text === message.text));
  function close() {
    setMode(null);
    setError("");
    requestAnimationFrame(() => {
      if (document.activeElement === document.body)
        trigger.current?.focus({ preventScroll: true });
    });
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
        aria-expanded={mode === "menu"}
        disabled={busy}
        onClick={() => (mode ? close() : setMode("menu"))}
      >
        <Ellipsis size={17} />
      </button>
      {mode === "menu" && (
        <div
          className="chat-choices"
          role="group"
          aria-label="메시지 작업 목록"
          ref={choices}
        >
          {onReport && (
            <button
              aria-haspopup="dialog"
              onClick={() => {
                setMode(null);
                trigger.current?.focus({ preventScroll: true });
                onReport();
              }}
            >
              <Flag size={16} aria-hidden="true" />
              신고
            </button>
          )}
          {canEdit && (
            <button
              onClick={() => {
                setDraft(draftFromMessage(message.text, names));
                setMode("edit");
              }}
            >
              <Pencil size={16} aria-hidden="true" />
              수정
            </button>
          )}
          {canDelete && (
            <button className="chat-danger" onClick={() => setMode("delete")}>
              <Trash2 size={16} aria-hidden="true" />
              삭제
            </button>
          )}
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
