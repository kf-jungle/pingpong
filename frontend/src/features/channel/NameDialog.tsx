import { useDisplay } from "../../shared/display/language";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { RequiredField } from "../room/formFields";
import { entryOutcomeUnknown } from "../room/roomApi";
import { RoomDialog } from "../room/RoomDialog";
import { maxNameLength, serverError } from "./serverApi";

/** 이름 하나를 받아 서버나 채널을 만들고, 이름을 바꾸고, 지우는 창. 임시방 만들기 창과 같은 모양을 쓴다. */
export function NameDialog({
  title,
  label,
  placeholder,
  submitText,
  initial = "",
  busyText = "만드는 중…",
  unknownText = "만들어졌는지 확인하지 못했어요. 다시 만들기 전에 창을 닫고 목록을 확인해 주세요.",
  accept,
  close,
  submit,
  before,
  after,
}: {
  title: string;
  label: string;
  placeholder?: string;
  submitText: string;
  initial?: string;
  busyText?: string;
  /** 저장된 뒤 응답만 끊겼을 수 있을 때 보여 준다. */
  unknownText?: string;
  /** 지울 때만 쓴다. 이 이름을 쓰기 전에는 보낼 수 없다. */
  accept?: (name: string) => boolean;
  close: () => void;
  /** 저장한 뒤, 창이 아직 열려 있을 때 할 일을 돌려준다. */
  submit: (name: string) => Promise<() => void>;
  before?: ReactNode;
  after?: ReactNode;
}) {
  const { t } = useDisplay();
  const client = useQueryClient();
  const [name, setName] = useState(initial);
  const [missing, setMissing] = useState(false);
  // isPending은 다음 렌더링에야 바뀐다. 그 전에 두 번 누르면 두 개가 만들어지므로 누르는 순간 막는다.
  const sent = useRef(false);
  // 저장하는 동안 뒤로 가면 보고 있던 화면에 그대로 둔다. useEffect는 화면이 바뀐 뒤 늦게 정리돼 그사이 온 응답이 화면을 옮긴다.
  const shown = useRef(false);
  useLayoutEffect(() => {
    shown.current = true;
    return () => {
      shown.current = false;
    };
  }, []);
  const save = useMutation({
    mutationFn: async (value: string) => {
      const finish = await submit(value);
      if (shown.current) finish();
    },
    networkMode: "always",
    onError: (error) => {
      sent.current = false;
      // 저장된 뒤 응답만 끊겼을 수 있다. 아직 지울 수 없으니 목록을 새로 받아 두 번 만들지 않게 한다.
      if (entryOutcomeUnknown(error)) {
        void client.invalidateQueries({ queryKey: ["servers"] });
        void client.invalidateQueries({ queryKey: ["notification-settings"] });
      }
    },
  });
  const busy = save.isPending || save.isSuccess;
  // 저장하는 동안 닫고 다시 만들면 같은 것이 두 개 생긴다. 요청은 10초 안에 끝난다.
  const leave = () => {
    if (!sent.current) close();
  };
  return (
    <RoomDialog title={t(title)} close={leave} pending={busy}>
      <div className="room-page room-create">
        <form
          className={accept ? "room-card channel-delete" : "room-card"}
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            if (sent.current || (accept && !accept(name))) return;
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
              label={t(label)}
              placeholder={placeholder}
              maxLength={maxNameLength}
              autoComplete="off"
              value={name}
              error={missing ? t("{0}을 입력해 주세요.", t(label)) : undefined}
              onChange={(event) => {
                setName(event.target.value);
                setMissing(false);
              }}
            />
            {after}
          </fieldset>
          {save.isError && (
            <p role="alert">
              {entryOutcomeUnknown(save.error)
                ? t(unknownText)
                : t(serverError(save.error))}
            </p>
          )}
          <div className="room-actions">
            <button type="button" disabled={busy} onClick={leave}>
              {t("취소")}
            </button>
            <button type="submit" disabled={busy || (accept && !accept(name))}>
              {t(busy ? busyText : submitText)}
            </button>
          </div>
        </form>
      </div>
    </RoomDialog>
  );
}
