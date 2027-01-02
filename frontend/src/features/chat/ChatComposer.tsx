import { useDisplay } from "../../shared/display/language";
import {
  type ReactNode,
  Fragment,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  Bold,
  Italic,
  Underline,
  Strikethrough,
  Code,
  SquareCode,
  Heading,
  List,
  Quote,
  EyeOff,
  AtSign,
  Send,
} from "lucide-react";
import {
  addMention,
  editDraft,
  messageBody,
  triggerAt,
  updateDraft,
  type Draft,
} from "./mentionDraft";

type Member = { userId: string; nickname: string; tag: string };
type Picker = { start: number; end: number; query: string };
type Props = {
  replyPreview?: ReactNode;
  members?: Member[];
  channels?: Member[];
  draft: Draft;
  change: (draft: Draft) => void;
  send: (body: string) => void;
};

export function ChatComposer({
  replyPreview,
  members,
  channels,
  draft,
  change,
  send,
}: Props) {
  const { t } = useDisplay();
  const input = useRef<HTMLTextAreaElement>(null);
  const mirror = useRef<HTMLDivElement>(null);
  const caret = useRef<number | null>(null);
  const popup = useId();
  const [picker, setPicker] = useState<Picker | null>(null);
  const [active, setActive] = useState(0);
  const [selected, select] = useState<[number, number] | null>(null);
  const composing = useRef(false);
  const tools = [
    [t("굵게"), Bold, "**", "**", "b"],
    [t("기울임"), Italic, "*", "*", "i"],
    [t("밑줄"), Underline, "__", "__", "u"],
    [t("취소선"), Strikethrough, "~~", "~~"],
    [t("스포일러"), EyeOff, "||", "||"],
    [t("인라인 코드"), Code, "`", "`"],
    [t("코드 블록"), SquareCode, "```\n", "\n```"],
    [t("제목"), Heading, "# ", ""],
    [t("목록"), List, "- ", ""],
    [t("인용문"), Quote, "> ", ""],
  ] as const;
  function format(left: string, right: string) {
    if (!selected) return;
    let [start, end] = selected;
    let next = draft;
    if (!right) {
      start = draft.text.lastIndexOf("\n", start - 1) + 1;
      for (let i = end - 1; i >= start; i--)
        if (i === start || draft.text[i - 1] === "\n") {
          next = editDraft(next, i, i, left);
          end += left.length;
        }
    } else {
      next = editDraft(editDraft(draft, end, end, right), start, start, left);
      end += left.length + right.length;
    }
    replace(next, end);
    select(null);
  }
  const body = messageBody(draft);
  const valid = !!body && body.length <= 4000;
  const matches =
    picker && members
      ? (draft.text[picker.start] === "#" ? (channels ?? []) : members).filter(
          (m) =>
            (m.nickname + "#" + m.tag)
              .toLowerCase()
              .includes(picker.query.toLowerCase()),
        )
      : [];
  function show(value: Picker | null) {
    setActive(0);
    setPicker(members ? value : null);
  }
  function replace(next: Draft, position: number) {
    caret.current = position;
    show(null);
    change(next);
  }
  function choose(member: Member) {
    if (!picker) return;
    const next = addMention(draft, picker, member);
    replace(next.draft, next.caret);
  }
  function submit() {
    if (!valid) return;
    show(null);
    select(null);
    send(body);
    input.current?.focus();
  }
  function syncScroll() {
    if (mirror.current && input.current)
      mirror.current.scrollTop = input.current.scrollTop;
  }
  useLayoutEffect(() => {
    if (caret.current !== null) {
      input.current?.focus();
      input.current?.setSelectionRange(caret.current, caret.current);
      caret.current = null;
    }
    syncScroll();
  }, [draft]);
  useLayoutEffect(() => {
    if (picker)
      document
        .getElementById(popup + "-" + active)
        ?.scrollIntoView({ block: "nearest" });
  }, [picker, popup, active]);

  return (
    <form
      className="chat-compose"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) {
          show(null);
          select(null);
        }
      }}
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      {selected && !picker && (
        <div
          className="chat-format"
          role="group"
          aria-label={t("텍스트 서식")}
          onMouseDown={(e) => e.preventDefault()}
        >
          {tools.map(([label, Icon, left, right]) => (
            <button
              key={label}
              type="button"
              title={label}
              aria-label={label}
              onClick={() => format(left, right)}
            >
              <Icon size={16} />
            </button>
          ))}
        </div>
      )}
      {members && picker && (
        <div
          className="chat-people"
          id={popup}
          role="group"
          aria-label={t("멘션할 멤버")}
        >
          {matches.length === 0 ? (
            <span role="status">
              {members.length
                ? t("일치하는 멤버가 없어요.")
                : t("멘션할 수 있는 멤버가 없어요.")}
            </span>
          ) : (
            matches.map((member, i) => (
              <button
                type="button"
                key={member.userId}
                aria-label={member.nickname + "#" + member.tag}
                id={popup + "-" + i}
                data-active={active === i}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(member)}
              >
                {member.nickname}
                <span>#{member.tag}</span>
              </button>
            ))
          )}
        </div>
      )}
      {replyPreview}
      <div className="chat-line">
        {members && (
          <button
            type="button"
            aria-label={t("멤버 멘션")}
            aria-expanded={!!picker}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              const el = input.current;
              if (!el) return;
              el.focus();
              show(
                picker
                  ? null
                  : {
                      start: el.selectionStart,
                      end: el.selectionEnd,
                      query: "",
                    },
              );
            }}
          >
            <AtSign size={18} />
          </button>
        )}
        <div className="chat-editor">
          {draft.mentions.length > 0 && (
            <div className="chat-ink" aria-hidden="true" ref={mirror}>
              {draft.mentions.map((m, i) => (
                <Fragment key={m.start}>
                  {draft.text.slice(draft.mentions[i - 1]?.end ?? 0, m.start)}
                  <mark>{draft.text.slice(m.start, m.end)}</mark>
                </Fragment>
              ))}
              {draft.text.slice(draft.mentions.at(-1)?.end)}
            </div>
          )}
          <textarea
            rows={1}
            maxLength={4000}
            ref={input}
            aria-label={t("메시지 입력")}
            placeholder={t("메시지를 입력하세요")}
            aria-controls={picker ? popup : undefined}
            aria-activedescendant={
              matches[active] ? popup + "-" + active : undefined
            }
            aria-autocomplete={members ? "list" : undefined}
            value={draft.text}
            onScroll={syncScroll}
            onChange={(e) => {
              const { value, selectionStart } = e.currentTarget;
              const next = updateDraft(draft, value, selectionStart);
              change(next);
              show(triggerAt(next, selectionStart));
            }}
            onCompositionStart={() => {
              composing.current = true;
              select(null);
            }}
            onCompositionEnd={() => {
              composing.current = false;
            }}
            onSelect={(e) => {
              const { selectionStart: a, selectionEnd: b } = e.currentTarget;
              select(a !== b && !composing.current ? [a, b] : null);
              if (
                picker &&
                (e.currentTarget.selectionStart !== picker.end ||
                  e.currentTarget.selectionEnd !== picker.end)
              )
                show(null);
            }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing || e.keyCode === 229) return;
              if (selected) {
                if (e.key === "Escape") {
                  select(null);
                  e.preventDefault();
                  return;
                }
                if (e.ctrlKey || e.metaKey) {
                  const tool = tools.find(
                    (item) => item[4] === e.key.toLowerCase(),
                  );
                  if (tool) {
                    e.preventDefault();
                    format(tool[2], tool[3]);
                    return;
                  }
                }
              }
              if (picker && e.key === "Escape") {
                e.preventDefault();
                show(null);
                return;
              }
              if (
                matches.length &&
                (e.key === "ArrowUp" || e.key === "ArrowDown")
              ) {
                e.preventDefault();
                setActive(
                  (active + (e.key === "ArrowUp" ? -1 : 1) + matches.length) %
                    matches.length,
                );
                return;
              }
              if (
                !e.shiftKey &&
                matches[active] &&
                (e.key === "Enter" || e.key === "Tab")
              ) {
                e.preventDefault();
                choose(matches[active]);
                return;
              }
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                submit();
                return;
              }
              const { selectionStart: start, selectionEnd: end } =
                e.currentTarget;
              if (start !== end) return;
              const target = draft.mentions.find(
                (m) =>
                  (e.key === "Backspace" && m.end === start) ||
                  (e.key === "Delete" && m.start === end),
              );
              if (target) {
                e.preventDefault();
                replace(
                  editDraft(draft, target.start, target.end, ""),
                  target.start,
                );
              }
            }}
          />
        </div>
        <button
          type="submit"
          className="chat-send"
          aria-label={t("보내기")}
          disabled={!valid}
        >
          <Send size={17} />
        </button>
      </div>
      {body.length > 4000 ? (
        <small role="alert">
          {t("멘션을 포함해 4,000자까지 보낼 수 있어요.")}
        </small>
      ) : (
        <small className="chat-keys">
          {t("Enter 전송 · Shift + Enter 줄바꿈")}
        </small>
      )}
    </form>
  );
}
