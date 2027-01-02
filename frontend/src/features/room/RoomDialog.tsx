import { useDisplay } from "../../shared/display/language";
import { useId, useLayoutEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

function show(dialog: HTMLDialogElement) {
  if (dialog.showModal) dialog.showModal();
  else dialog.open = true;
}

export function RoomDialog({
  title,
  close,
  pending = false,
  children,
}: {
  title: string;
  close: () => void;
  /** 결과를 놓치지 않게 요청이 끝날 때까지 닫지 못하게 한다. */
  pending?: boolean;
  children: ReactNode;
}) {
  const { t } = useDisplay();
  const id = useId();
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    show(dialog);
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
      onCancel={(event) => {
        if (pending) event.preventDefault();
        else close();
      }}
      // Esc를 이어서 누르면 브라우저는 위에서 막아도 닫는다.
      onClose={({ currentTarget: dialog }) => {
        if (pending && !dialog.open) show(dialog);
      }}
    >
      <header>
        <h2 tabIndex={-1} id={id}>
          {t(title)}
        </h2>
        <button
          type="button"
          aria-label={t("닫기")}
          disabled={pending}
          onClick={close}
        >
          <X size={20} aria-hidden="true" />
        </button>
      </header>
      {children}
    </dialog>,
    document.body,
  );
}
