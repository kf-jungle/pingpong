import { useId, useLayoutEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

export function RoomDialog({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const id = useId();
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    if (dialog.showModal) dialog.showModal();
    else dialog.open = true;
    dialog.querySelector("h2")?.focus();
    return () => dialog.close?.();
  }, [title]);

  // 홈의 키보드 단축키와 버튼 위임 처리에서 독립적으로 동작한다.
  return createPortal(
    <dialog
      ref={ref}
      className="cr-ui cr-dialog"
      aria-labelledby={id}
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => event.stopPropagation()}
      onCancel={close}
    >
      <header>
        <h2 tabIndex={-1} id={id}>
          {title}
        </h2>
        <button type="button" aria-label="닫기" onClick={close}>
          <X size={20} aria-hidden="true" />
        </button>
      </header>
      {children}
    </dialog>,
    document.body,
  );
}
