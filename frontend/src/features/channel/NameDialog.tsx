import { useRef, useState, type ReactNode } from "react";
import { useMutation } from "@tanstack/react-query";
import { RequiredField } from "../room/formFields";
import { RoomDialog } from "../room/RoomDialog";
import { maxNameLength, serverError } from "./serverApi";

/** 이름 하나를 받아 서버나 채널을 만드는 창. 임시방 만들기 창과 같은 모양을 쓴다. */
export function NameDialog({
  title,
  label,
  placeholder,
  submitText,
  close,
  submit,
  before,
  after,
}: {
  title: string;
  label: string;
  placeholder: string;
  submitText: string;
  close: () => void;
  /** 새 목록을 보여 주고 창을 닫는 일까지 마친다. 실패하면 입력을 남기고 이유를 보여 준다. */
  submit: (name: string) => Promise<void>;
  before?: ReactNode;
  after?: ReactNode;
}) {
  const [name, setName] = useState("");
  const [missing, setMissing] = useState(false);
  // isPending은 다음 렌더링에야 바뀐다. 그 전에 두 번 누르면 두 개가 만들어지므로 누르는 순간 막는다.
  const sent = useRef(false);
  const save = useMutation({
    mutationFn: submit,
    networkMode: "always",
    onError: () => {
      sent.current = false;
    },
  });
  const busy = save.isPending || save.isSuccess;
  return (
    <RoomDialog title={title} close={close}>
      <div className="room-page room-create">
        <form
          className="room-card"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            if (sent.current) return;
            const value = name.trim();
            setMissing(!value);
            if (value) {
              sent.current = true;
              save.mutate(value);
            } else
              event.currentTarget
                .querySelector<HTMLInputElement>("input[required]")
                ?.focus();
          }}
        >
          <fieldset className="room-fields" disabled={busy}>
            {before}
            <RequiredField
              label={label}
              placeholder={placeholder}
              maxLength={maxNameLength}
              autoComplete="off"
              value={name}
              error={missing ? label + "을 입력해 주세요." : undefined}
              onChange={(event) => {
                setName(event.target.value);
                setMissing(false);
              }}
            />
            {after}
          </fieldset>
          {save.isError && <p role="alert">{serverError(save.error)}</p>}
          <div className="room-actions">
            <button type="button" onClick={close}>
              취소
            </button>
            <button type="submit" disabled={busy}>
              {busy ? "만드는 중…" : submitText}
            </button>
          </div>
        </form>
      </div>
    </RoomDialog>
  );
}
