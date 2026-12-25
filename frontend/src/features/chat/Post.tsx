import { createContext, useContext, useState, type ReactNode } from "react";
import { Ellipsis } from "lucide-react";
import { update, useDemo } from "../../app/store";
import { changePost, reactTo } from "./posts";

const PostId = createContext("");
export function Post({
  room,
  row,
  author,
  className,
  children,
}: {
  room: string;
  row: string;
  author: string;
  className: string;
  children: ReactNode;
}) {
  const id = room + "/" + row;
  const deleted = useDemo((s) => s.posts[id]?.deleted);
  if (deleted) return null;
  return (
    <PostId.Provider value={id}>
      <li
        className={className}
        data-sender={author}
        data-post-key={row}
        data-post-id={id}
        data-conversation={room}
      >
        {children}
      </li>
    </PostId.Provider>
  );
}
export function Translation({ children }: { children: ReactNode }) {
  const id = useContext(PostId);
  const text = useDemo((s) => s.posts[id]?.edited);
  return <p className="rev-main">{text ?? children}</p>;
}
export function MyText({ children }: { children: ReactNode }) {
  const id = useContext(PostId);
  const text = useDemo((s) => s.posts[id]?.edited);
  return <p>{text ?? children}</p>;
}
export function PostActivity({
  id,
  initial = {},
  children,
}: {
  id?: string;
  initial?: Record<string, number>;
  children?: ReactNode;
}) {
  const parent = useContext(PostId);
  const key = id ?? parent,
    change = useDemo((s) => s.posts[key]);
  const replies = useDemo((s) => s.messages["thread/" + key]);
  const changes = useDemo((s) => s.posts);
  const visible = replies?.filter(
    (r) => !changes["thread/" + key + "/" + r.id]?.deleted,
  );
  const count = (children ? 4 : 0) + (visible?.length ?? 0);
  const last = visible?.at(-1);
  const items = Array.from(
    new Set([...Object.keys(initial), ...Object.keys(change?.likes ?? {})]),
  );
  return (
    <>
      {change?.pinned && <small className="mut">고정됨</small>}
      {change?.edited && <small className="mut">수정됨</small>}
      {items.length > 0 && (
        <div className="rx">
          {items.map((k) => {
            const n = initial[k] ?? 0,
              active = change?.likes?.[k] ?? n < 0;
            const total = Math.abs(n) + Number(active) - Number(n < 0);
            return total ? (
              <button
                type="button"
                key={k}
                className={active ? "on" : ""}
                aria-pressed={active}
                onClick={(e) => {
                  e.stopPropagation();
                  reactTo(key, k, n < 0);
                }}
              >
                {k} <span className="num">{total}</span>
              </button>
            ) : null;
          })}
        </div>
      )}
      {count > 0 && (
        <button type="button" className="thr" data-go="thread">
          {children}
          <b>답글 {count}개</b>
          <span className="mut">
            마지막{" "}
            {last
              ? new Date(last.at).toLocaleTimeString("ko-KR", {
                  hour12: false,
                  hour: "2-digit",
                  minute: "2-digit",
                })
              : "20:53"}
          </span>
        </button>
      )}
    </>
  );
}
export function PostEditorButton() {
  return (
    <button
      className="ib sent-actions"
      data-quick=""
      aria-label="메시지 더 보기"
    >
      <Ellipsis className="ic" />
    </button>
  );
}
export function PostEditor() {
  const edit = useDemo((s) => s.editPost);
  if (!edit) return null;
  return (
    <Editor
      key={edit.target.id}
      text={edit.target.text}
      id={edit.target.id}
      remove={edit.remove}
      translation={edit.translation}
    />
  );
}
function Editor({
  id,
  text,
  remove,
  translation,
}: {
  id: string;
  text: string;
  remove: boolean;
  translation?: boolean;
}) {
  const [value, setValue] = useState(text);
  const title = translation ? "번역 고치기" : "메시지 수정";
  function close() {
    update({ editPost: null });
  }
  return (
    <div
      className="scrim dv-mid edit-overlay"
      onClick={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) close();
      }}
    >
      <form
        className="dlg t-r"
        role="dialog"
        aria-modal
        aria-label={
          remove ? "메시지 삭제" : translation ? title : "메시지 편집"
        }
        onSubmit={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (!remove && !value.trim()) return;
          changePost(
            id,
            remove
              ? { deleted: true, pinned: false }
              : { edited: value.trim() },
          );
          close();
        }}
      >
        <header className="dlg-h">
          <h2>{remove ? "메시지를 삭제할까요?" : title}</h2>
        </header>
        <div className="dlg-b">
          {remove ? (
            <p>{text}</p>
          ) : (
            <input
              className="rev-input"
              aria-label={title}
              maxLength={1000}
              autoFocus
              value={value}
              onChange={(e) => setValue(e.target.value)}
            />
          )}
        </div>
        <footer className="dlg-f">
          <button className="btn qui" type="button" onClick={close}>
            취소
          </button>
          <button className="btn pri" disabled={!remove && !value.trim()}>
            {remove ? "삭제 확인" : "저장"}
          </button>
        </footer>
      </form>
    </div>
  );
}
