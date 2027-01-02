import { useMutation } from "@tanstack/react-query";
import { Check, ChevronUp } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { accountError, updateMember, useMember } from "../account/account";
import { statuses, type Status } from "./presence";
import { PresenceLabel } from "./PresenceLabel";

/** 내 활동 상태를 보여 주고 바꾼다. */
export function StatusMenu() {
  const status = useMember()?.status;
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const save = useMutation({
    mutationFn: (next: Status) => updateMember({ status: next }),
    networkMode: "always",
    onSuccess: () => {
      setOpen(false);
      button.current?.focus();
    },
  });
  useEffect(() => {
    if (!open) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    const leave = (event: Event) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    window.addEventListener("keydown", escape);
    window.addEventListener("pointerdown", leave);
    window.addEventListener("focusin", leave);
    return () => {
      window.removeEventListener("keydown", escape);
      window.removeEventListener("pointerdown", leave);
      window.removeEventListener("focusin", leave);
    };
  }, [open]);
  return (
    <div className="status-menu" ref={root}>
      <button
        type="button"
        ref={button}
        title="활동 상태 바꾸기"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => {
          save.reset();
          setOpen(!open);
        }}
      >
        <span className="sr-only">내 활동 상태</span>
        <PresenceLabel status={status} />
        <ChevronUp size={14} aria-hidden="true" />
      </button>
      {open && (
        <div
          className="sy-menu status-choices"
          id={id}
          role="group"
          aria-label="활동 상태"
        >
          {(Object.keys(statuses) as Status[]).map((choice) => (
            <button
              type="button"
              className="sy-item"
              key={choice}
              aria-pressed={choice === status}
              disabled={save.isPending}
              onClick={() => save.mutate(choice)}
            >
              <i
                className={"presence-dot presence-" + choice}
                aria-hidden="true"
              />
              <span className="t">
                {choice === "offline" ? "오프라인으로 표시" : statuses[choice]}
              </span>
              {choice === status && <Check className="ic" aria-hidden="true" />}
            </button>
          ))}
          {save.isError && <p role="alert">{accountError(save.error)}</p>}
        </div>
      )}
    </div>
  );
}
