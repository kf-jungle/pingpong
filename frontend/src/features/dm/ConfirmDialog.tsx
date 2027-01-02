import type { ReactNode, SyntheticEvent } from "react";
import { RoomDialog } from "../room/RoomDialog";

/** 결과가 나올 때까지 열어 두고, 실패하면 같은 창에서 다시 시도한다. */
export function ConfirmDialog({
  title,
  children,
  confirm,
  destructive = true,
  pending,
  error,
  close,
  submit,
}: {
  title: string;
  children?: ReactNode;
  confirm: string;
  destructive?: boolean;
  pending: boolean;
  error?: string;
  close: () => void;
  submit: () => void;
}) {
  const leave = (event?: SyntheticEvent) => {
    if (pending) event?.preventDefault();
    else close();
  };
  return (
    <RoomDialog title={title} close={leave}>
      {children}
      {error && <p role="alert">{error}</p>}
      <footer className="cr-actions">
        <button type="button" disabled={pending} onClick={leave}>
          취소
        </button>
        <button
          type="button"
          className={destructive ? "cr-destructive" : "cr-primary"}
          disabled={pending}
          onClick={submit}
        >
          {pending ? "처리하는 중…" : error ? "다시 시도" : confirm}
        </button>
      </footer>
    </RoomDialog>
  );
}
