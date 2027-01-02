import { useLayoutEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import "./planning.css";
export function PlanDialog({
  title,
  children,
  close,
  side = false,
  busy = false,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
  side?: boolean;
  busy?: boolean;
}) {
  const el = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = el.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={el}
      className={"chat-plan t-r" + (side ? " plan-side" : "")}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
      onClick={(e) => {
        if (e.target !== el.current || busy) return;
        const r = e.currentTarget.getBoundingClientRect();
        if (
          e.clientX < r.left ||
          e.clientX > r.right ||
          e.clientY < r.top ||
          e.clientY > r.bottom
        )
          close();
      }}
    >
      <header>
        <h2>{title}</h2>
        <button
          type="button"
          disabled={busy}
          aria-label={title + " 닫기"}
          onClick={close}
        >
          <X size={18} />
        </button>
      </header>
      {children}
    </dialog>
  );
}
