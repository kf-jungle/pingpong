import { useDisplay } from "../../shared/display/language";
import { useMutation } from "@tanstack/react-query";
import { Check, ChevronUp } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { ApiError } from "../../shared/api/client";
import {
  accountError,
  checkAccount,
  updateMember,
  useMember,
} from "../account/account";
import { statuses, type Status } from "./presence";
import { PresenceLabel } from "./PresenceLabel";

// 이 요청의 FORBIDDEN은 보낸 회원 ID와 로그인한 회원이 다를 때만 온다.
const accountChanged = (error: unknown) =>
  error instanceof ApiError && error.code === "FORBIDDEN";

/** 내 활동 상태를 보여 주고 바꾼다. */
export function StatusMenu() {
  const { t } = useDisplay();
  const member = useMember();
  const status = member?.status;
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const save = useMutation({
    // 다른 탭에서 계정이 바뀐 것을 이 탭이 모를 수 있다. 화면에 보이는 회원이 아니면 서버가 거절한다.
    mutationFn: (next: Status) =>
      updateMember({ status: next, expectedUserId: member?.userId }),
    networkMode: "always",
    onSuccess: () => {
      setOpen(false);
      button.current?.focus();
    },
    // 지금 로그인한 계정을 보여 준 다음에 거절된 이유를 안내한다.
    onError: (error) => (accountChanged(error) ? checkAccount() : undefined),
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
        title={t("활동 상태 바꾸기")}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => {
          save.reset();
          setOpen(!open);
        }}
      >
        <span className="sr-only">{t("내 활동 상태")}</span>
        <PresenceLabel status={status} />
        <ChevronUp size={14} aria-hidden="true" />
      </button>
      {open && (
        <div
          className="sy-menu status-choices"
          id={id}
          role="group"
          aria-label={t("활동 상태")}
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
                {t(
                  choice === "offline" ? "오프라인으로 표시" : statuses[choice],
                )}
              </span>
              {choice === status && <Check className="ic" aria-hidden="true" />}
            </button>
          ))}
          {save.isError && (
            <p role="alert">
              {t(
                accountChanged(save.error)
                  ? "로그인한 계정이 바뀌어 상태를 바꾸지 않았어요. 지금 계정을 확인하고 다시 골라 주세요."
                  : accountError(save.error),
              )}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
