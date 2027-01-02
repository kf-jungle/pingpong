import { useLayoutEffect, useRef } from "react";

export function BanConfirmation({
  action,
  target,
  onCancel,
}: {
  action: "ban" | "unban";
  target: string;
  onCancel: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const label = action === "ban" ? "차단" : "차단 해제";
  const title = `${target} 님 ${label}`;

  useLayoutEffect(() => {
    const dialog = ref.current!;
    if (dialog.showModal) dialog.showModal();
    else dialog.open = true;
    return () => dialog.close?.();
  }, []);

  useLayoutEffect(() => {
    // 포커스가 창 밖에 있을 때도 화면 전체의 Esc 이동보다 확인창 닫기를 먼저 처리한다.
    function guardShortcuts(event: KeyboardEvent) {
      if (event.key !== "Escape") {
        if (!event.composedPath().includes(ref.current!))
          event.stopPropagation();
        return;
      }
      event.stopPropagation();
      if (event.isComposing) return;
      event.preventDefault();
      onCancel();
    }
    window.addEventListener("keydown", guardShortcuts, true);
    return () => {
      window.removeEventListener("keydown", guardShortcuts, true);
    };
  }, [onCancel]);

  return (
    <dialog
      className="dlg"
      style={{ margin: "auto", border: 0, maxHeight: "90vh", overflow: "auto" }}
      ref={ref}
      aria-label={title}
      onCancel={onCancel}
      onKeyDown={(event) => event.stopPropagation()}
    >
      <header className="dlg-h">
        <h2>{title}</h2>
      </header>
      <div className="dlg-b">
        <p>
          {action === "ban"
            ? "진행 중인 서버 통화가 종료됩니다. 차단을 해제할 때까지 서버와 채팅 기록에 접근할 수 없고, 초대를 받아도 재가입할 수 없습니다."
            : "차단을 해제하면 남아 있는 기존 역할에서 허용한 범위 안에서만 다시 접근할 수 있습니다."}
        </p>
        <label className="fld">
          <span className="lb">{label} 사유</span>
          <input className="inp" type="text" required autoComplete="off" />
        </label>
        <p className="hint">
          화면 미리보기입니다. 입력한 사유는 전송되지 않으며 실제 조치는
          적용되지 않습니다.
        </p>
      </div>
      <footer className="dlg-f">
        <button className="btn qui" type="button" onClick={onCancel}>
          취소
        </button>
        <button className="btn dan" type="button" disabled>
          {label}
        </button>
      </footer>
    </dialog>
  );
}
