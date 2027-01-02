import { useDisplay } from "../../shared/display/language";
import { Reply, MessagesSquare, Share2, Pin, PinOff } from "lucide-react";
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
  onPin,
  canDelete,
  onReport,
  onReply,
  onShare,
  onThread,
  names,
}: {
  message: ChatMessage;
  user: string;
  canEdit: boolean;
  onPin?: () => void;
  canDelete: boolean;
  onReply?: () => void;
  onShare?: () => void;
  onThread?: () => void;
  onReport?: () => void;
  names: ReadonlyMap<string, string>;
}) {
  const { t } = useDisplay();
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
      if (!button.parentElement?.contains(e.target as Node)) setMode(null);
    };
    // 메뉴를 열기 직전에 발생한 스크롤 이벤트가 늦게 도착할 수 있다.
    const openedAt = list.scrollTop;
    const onScroll = () => {
      if (list.scrollTop !== openedAt) setMode(null);
    };
    document.addEventListener("pointerdown", dismiss);
    list.addEventListener("scroll", onScroll);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      list.removeEventListener("scroll", onScroll);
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
        aria-label={t("메시지 작업")}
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
          aria-label={t("메시지 작업 목록")}
          ref={choices}
        >
          {onReply && (
            <button
              onClick={() => {
                setMode(null);
                onReply();
              }}
            >
              <Reply size={16} />
              {t("답장")}
            </button>
          )}
          {onThread && (
            <button
              onClick={() => {
                close();
                onThread();
              }}
            >
              <MessagesSquare size={16} />
              {t("스레드")}
            </button>
          )}
          {onShare && (
            <button
              onClick={() => {
                close();
                onShare();
              }}
            >
              <Share2 size={16} />
              {t("채널에 공유")}
            </button>
          )}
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
              {t("신고")}
            </button>
          )}
          {onPin && (
            <button
              onClick={() => {
                close();
                onPin();
              }}
            >
              {message.pinned ? <PinOff size={16} /> : <Pin size={16} />}
              {t(message.pinned ? "고정 해제" : "고정")}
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
              {t("수정")}
            </button>
          )}
          {canDelete && (
            <button className="chat-danger" onClick={() => setMode("delete")}>
              <Trash2 size={16} aria-hidden="true" />
              {t("삭제")}
            </button>
          )}
        </div>
      )}
      {(mode === "edit" || mode === "delete") && (
        <div
          className="chat-change"
          data-editing={editing || undefined}
          role="group"
          aria-label={t(mode === "edit" ? "메시지 수정" : "메시지 삭제")}
        >
          {mode === "edit" ? (
            <textarea
              aria-label={t("수정할 메시지")}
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
            <p>
              {t(
                message.pinned
                  ? "이 메시지를 삭제할까요? 삭제하면 고정이 자동으로 해제되고 고정 목록에서도 사라집니다."
                  : "이 메시지를 삭제할까요? 대화에서 바로 사라집니다.",
              )}
            </p>
          )}
          {mode === "edit" && text.length > 4000 && (
            <p role="alert">{t("4,000자 이내로 입력해 주세요.")}</p>
          )}
          {error && <p role="alert">{t(error)}</p>}
          <div className="chat-change-controls">
            {editing && <span aria-hidden="true">{t("Esc로")}</span>}
            <button disabled={busy} onClick={close}>
              {t("취소")}
            </button>
            {editing && <span aria-hidden="true">{t("· Enter로")}</span>}
            <button
              className={mode === "delete" ? "chat-danger" : "chat-save"}
              disabled={disabled}
              onClick={() => void confirm()}
            >
              {t(editing ? (busy ? "저장 중…" : "저장") : "삭제 확인")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
