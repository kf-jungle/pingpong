import { useEffect, useRef, useState } from "react";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import {
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Pin,
  PinOff,
  SmilePlus,
  X,
  Users,
} from "lucide-react";
import { useDisplay } from "../../shared/display/language";
import { people, problem, type Pins } from "./activityApi";
import { emojis, type ChatMessage, type Reaction } from "./messageApi";
import "./activity.css";

type Jump = (id: string, seq: string) => void;
export function PinBar({
  pins,
  jump,
  unpin,
}: {
  pins: Pins;
  jump: Jump;
  unpin: (m: ChatMessage) => void;
}) {
  const { t, locale } = useDisplay();
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const [back, setBack] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    function dismiss(e: Event) {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [open]);
  const count = pins.items.length;
  if (!count) return null;
  const current = index % count;
  const item = pins.items[current];
  function view(m: ChatMessage) {
    setOpen(false);
    jump(m.id, m.seq);
  }
  function step(n: number) {
    setBack(n < 0);
    setIndex((current + n + count) % count);
  }
  const preview = (m: ChatMessage) =>
    m.roomInvite?.roomName ??
    m.text.replace(/\|\|[\s\S]*?\|\|/g, "[" + t("스포일러") + "]");
  const summary = preview(item)
    .trim()
    .replace(/[ \t]*[\r\n][\s\S]*$/, "…");
  return (
    <div
      className="pin-area"
      ref={box}
      onKeyDown={(e) => {
        if (e.key === "Escape") setOpen(false);
      }}
    >
      <div className="pin-row">
        <Pin size={16} aria-hidden />
        <button className="pin-text" onClick={() => view(item)}>
          <span key={item.id} className={back ? "pin-back" : ""}>
            {summary}
          </span>
        </button>
        {count > 1 && (
          <>
            <button aria-label={t("이전")} onClick={() => step(-1)}>
              <ChevronLeft size={16} />
            </button>
            <span>
              {current + 1}/{count}
            </span>
            <button aria-label={t("다음")} onClick={() => step(1)}>
              <ChevronRight size={16} />
            </button>
          </>
        )}
        <button
          aria-label={t("고정 메시지")}
          className="pin-toggle"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          <span>{t("고정 메시지")}</span>
          <ChevronDown size={15} aria-hidden />
        </button>
      </div>
      {open && (
        <div className="pin-list">
          <header>
            <strong>{t("고정 메시지")}</strong>
            <small>{count} / 10</small>
          </header>
          {pins.items.map((m) => (
            <div key={m.id}>
              <button onClick={() => view(m)}>
                <span className="pin-author" aria-hidden>
                  {Array.from(m.nickname)[0]}
                </span>
                <span className="pin-details">
                  <span className="pin-meta">
                    <strong>{m.nickname}</strong>
                    <time dateTime={m.createdAt}>
                      {new Date(m.createdAt).toLocaleDateString(locale, {
                        month: "short",
                        day: "numeric",
                      })}
                    </time>
                  </span>
                  <span className="pin-preview">{preview(m)}</span>
                </span>
              </button>
              {pins.canUnpin && (
                <button
                  className="pin-remove"
                  title={t("고정 해제")}
                  aria-label={t("고정 해제")}
                  onClick={() => unpin(m)}
                >
                  <PinOff size={16} />
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function PinNotice({ m, jump }: { m: ChatMessage; jump: Jump }) {
  const { t } = useDisplay();
  const n = m.notice;
  if (!n) return null;
  return (
    <div className="pin-notice">
      <Pin size={13} />{" "}
      <span>
        {m.nickname}
        {t("님이 메시지를 고정했습니다.")}
      </span>
      {n.released ? (
        <span>({t("고정 해제됨")})</span>
      ) : (
        <button onClick={() => jump(n.targetId, n.targetSeq)}>
          {t("메시지 보기")}
        </button>
      )}
    </div>
  );
}

type Props = {
  m: ChatMessage;
  user: string;
  canReact: boolean;
  canRemove: boolean;
  toggle: (emoji: string) => void;
};
function PersonList({
  m,
  user,
  initial,
  close,
}: {
  m: ChatMessage;
  user: string;
  initial: string;
  close: () => void;
}) {
  const { t } = useDisplay();
  const dialog = useRef<HTMLDialogElement>(null);
  const [tab, select] = useState(initial);
  const current = m.reactions?.find((r) => r.emoji === tab) ?? m.reactions?.[0];
  const emoji = current?.emoji ?? tab;
  const query = useInfiniteQuery({
    queryKey: ["reaction-members", user, m.channelId, m.id, emoji, m.version],
    initialPageParam: "0",
    gcTime: 0,
    retry: false,
    enabled: !!current,
    queryFn: ({ signal, pageParam }) => people(m, emoji, 50, pageParam, signal),
    getNextPageParam: (last) =>
      last.more ? last.items.at(-1)?.cursor : undefined,
  });
  useEffect(() => {
    const el = dialog.current;
    if (el && !el.open) el.showModal();
    return () => el?.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      className="reaction-dialog"
      aria-label={t("반응")}
      onCancel={close}
      onClick={(e) => {
        if (e.target === dialog.current) close();
      }}
    >
      <section>
        <header>
          <strong>{t("반응")}</strong>
          <button aria-label={t("닫기")} onClick={close}>
            <X size={17} />
          </button>
        </header>
        <div className="reaction-tabs">
          {m.reactions?.map((r) => (
            <button
              key={r.emoji}
              aria-pressed={emoji === r.emoji}
              onClick={() => select(r.emoji)}
            >
              {r.emoji} {r.count}
            </button>
          ))}
        </div>
        {current && query.isPending && <p>{t("불러오는 중…")}</p>}
        {query.isError && (
          <button onClick={() => void query.refetch()}>
            {t(problem(query.error))}
          </button>
        )}
        <ul>
          {query.data?.pages
            .flatMap((p) => p.items)
            .map((person) => (
              <li key={person.userId}>
                <span>{Array.from(person.nickname)[0]}</span>
                {person.nickname}
              </li>
            ))}
        </ul>
        {query.hasNextPage && (
          <button
            disabled={query.isFetchingNextPage}
            onClick={() => void query.fetchNextPage()}
          >
            {t("더 보기")}
          </button>
        )}
      </section>
    </dialog>
  );
}
function Chip({
  m,
  user,
  r,
  canReact,
  canRemove,
  toggle,
  show,
}: Props & { r: Reaction; show: () => void }) {
  const { t } = useDisplay();
  const [hover, set] = useState(false);
  const { data } = useQuery({
    queryKey: ["reaction-preview", user, m.channelId, m.id, r.emoji, m.version],
    enabled: hover,
    gcTime: 10000,
    staleTime: 5000,
    retry: false,
    queryFn: ({ signal }) => people(m, r.emoji, 3, "0", signal),
  });
  return (
    <span
      className="reaction-chip"
      onMouseEnter={() => set(true)}
      onMouseLeave={() => set(false)}
      onFocus={() => set(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) set(false);
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") set(false);
      }}
    >
      <button
        aria-pressed={r.mine}
        disabled={r.mine ? !canRemove : !canReact}
        onClick={() => toggle(r.emoji)}
      >
        {r.emoji} {r.count}
      </button>
      {hover && (
        <span className="reaction-preview">
          {data && (
            <span>
              {data.items.map((i) => i.nickname).join(", ")}
              {r.count > 3 ? " +" + (r.count - 3) : ""}
            </span>
          )}
          <button onClick={show}>{t("전체 보기")}</button>
        </span>
      )}
    </span>
  );
}
export function ReactionBar(props: Props) {
  const { t } = useDisplay();
  const { m, canReact, toggle } = props;
  const [open, set] = useState(false);
  const [tab, select] = useState("");
  const first = m.reactions?.[0];
  if (!canReact && !first) return null;
  return (
    <div
      className="reaction-row"
      onKeyDown={(e) => {
        if (e.key === "Escape") set(false);
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) set(false);
      }}
    >
      {m.reactions?.map((r) => (
        <Chip key={r.emoji} {...props} r={r} show={() => select(r.emoji)} />
      ))}
      {canReact && (
        <button
          className="reaction-add"
          aria-label={t("반응 추가")}
          aria-expanded={open}
          onClick={() => set(!open)}
        >
          <SmilePlus size={16} />
        </button>
      )}
      {first && (
        <button
          className="reaction-all"
          aria-label={t("전체 보기")}
          onClick={() => select(first.emoji)}
        >
          <Users size={14} />
        </button>
      )}
      {open && (
        <div className="reaction-choices">
          {emojis.map((emoji) => (
            <button
              key={emoji}
              aria-pressed={
                !!m.reactions?.some((r) => r.emoji === emoji && r.mine)
              }
              onClick={() => {
                set(false);
                toggle(emoji);
              }}
            >
              {emoji}
            </button>
          ))}
        </div>
      )}
      {tab && (
        <PersonList
          user={props.user}
          initial={tab}
          m={m}
          close={() => select("")}
        />
      )}
    </div>
  );
}
