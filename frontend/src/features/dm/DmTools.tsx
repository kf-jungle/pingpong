import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import {
  Ban,
  Bell,
  BellOff,
  EyeOff,
  LockKeyhole,
  LogOut,
  Ellipsis,
  RotateCw,
  Users,
} from "lucide-react";
import type { Change } from "../settings/notifications";
import { useSettingsEditor } from "../settings/usePreferences";
import { BlockDialog } from "../friends/BlockDialog";
import { useBlocks, useSetBlocked } from "../friends/blockApi";
import type { Friend } from "../friends/friendApi";
import { ConfirmDialog } from "./ConfirmDialog";
import { dmError, type Dm } from "./dmApi";
import { HideDialog } from "./DmList";
import { DmPeople } from "./DmPeople";
import { useCloseDm, useDmNotice } from "./useDms";

export function DmTools({ dm, userId }: { dm: Dm; userId: string }) {
  const [open, setOpen] = useState<"people" | "hide" | "leave" | null>(null);
  const [expanded, expand] = useState(false);
  const options = useId();
  const tools = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  function dismiss() {
    expand(false);
    trigger.current?.focus();
  }
  useEffect(() => {
    if (!expanded) return;
    function away(e: Event) {
      if (
        e.target instanceof Node &&
        !tools.current?.contains(e.target) &&
        !(e.target instanceof Element && e.target.closest("dialog"))
      )
        expand(false);
    }
    document.addEventListener("pointerdown", away);
    document.addEventListener("focusin", away);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("focusin", away);
    };
  }, [expanded]);
  const hide = useCloseDm("hide");
  const leave = useCloseDm("leave");
  const close = () => setOpen(null);
  const group = dm.type === "group";
  const other = dm.members.find((m) => m.userId !== userId);
  return (
    <div
      className="chat-toolbar dm-toolbar"
      ref={tools}
      onKeyDown={(e) => {
        if (e.key === "Escape" && expanded) {
          e.preventDefault();
          e.stopPropagation();
          dismiss();
        }
      }}
    >
      {group && (
        <Tool
          icon={<Users size={17} aria-hidden="true" />}
          label={`참여자 ${dm.members.length}명`}
          onClick={() => {
            expand(false);
            setOpen("people");
          }}
        />
      )}
      <button
        type="button"
        ref={trigger}
        aria-label="대화 더보기"
        title="대화 더보기"
        aria-expanded={expanded}
        aria-controls={options}
        onClick={() => expand(!expanded)}
      >
        <Ellipsis size={20} />
      </button>
      <div
        id={options}
        className="dm-options"
        role="group"
        aria-label="대화 관리"
        hidden={!expanded}
      >
        <AlertButton channelId={dm.channelId} />
        <Tool
          icon={<EyeOff size={17} aria-hidden="true" />}
          label="숨기기"
          disabled={hide.isPending}
          onClick={() => {
            dismiss();
            hide.reset();
            if (group) setOpen("hide");
            else hide.mutate(dm.channelId, { onError: () => setOpen("hide") });
          }}
        />
        {group ? (
          <Tool
            icon={<LogOut size={17} aria-hidden="true" />}
            label="나가기"
            onClick={() => {
              dismiss();
              leave.reset();
              setOpen("leave");
            }}
          />
        ) : (
          other && <BlockButton person={other} dismiss={dismiss} />
        )}
      </div>
      {open === "people" && <DmPeople dm={dm} userId={userId} close={close} />}
      {open === "hide" && <HideDialog dm={dm} hide={hide} close={close} />}
      {open === "leave" && (
        <ConfirmDialog
          title="이 그룹에서 나갈까요?"
          confirm="나가기"
          pending={leave.isPending}
          error={leave.isError ? dmError(leave.error) : undefined}
          close={close}
          submit={() => leave.mutate(dm.channelId)}
        >
          <p>
            {other
              ? "나가면 지난 대화를 볼 수 없고, 다시 들어오려면 남은 사람이 추가해 줘야 해요. 내가 쓴 글은 남은 사람에게 계속 보여요."
              : "마지막 참여자라 대화가 모두 삭제돼요. 되돌릴 수 없어요."}
          </p>
        </ConfirmDialog>
      )}
    </div>
  );
}

/** 글은 열렸는데 대화 정보만 받지 못하면 차단과 나가기를 할 수 없다. 다시 받을 방법을 둔다. */
export function DmRetry({ retry }: { retry: () => void }) {
  return (
    <div className="chat-toolbar dm-toolbar">
      <Tool
        icon={<RotateCw size={17} aria-hidden="true" />}
        label="대화 정보 다시 받기"
        onClick={retry}
      />
    </div>
  );
}

function Tool({
  icon,
  label,
  title = label,
  pressed,
  disabled,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  title?: string;
  pressed?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={title}
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}

function AlertButton({ channelId }: { channelId: string }) {
  const { p, save, query } = useSettingsEditor();
  const [failed, setFailed] = useState<Change["mode"]>();
  if (!p) return null;
  const muted = p.mutedDms.includes(channelId);
  // 응답만 끊겼으면 설정은 이미 바뀌었을 수 있다. 다시 시도할 때 반대로 뒤집지 않게 처음 고른 값을 보낸다.
  const change = (mode: Change["mode"]) =>
    save.mutate(
      { channelId, mode },
      {
        onSuccess: () => setFailed(undefined),
        onError: () => {
          setFailed(mode);
          // 이 창을 취소해도 단추가 서버에 저장된 값을 보이게 한다.
          void query.refetch();
        },
      },
    );
  const Icon = muted ? BellOff : Bell;
  return (
    <>
      <Tool
        icon={<Icon size={17} aria-hidden="true" />}
        label={muted ? "알림 켜기" : "알림 끄기"}
        title={
          p.mode !== "ALL"
            ? "기본 알림 설정 때문에 모든 대화의 팝업이 오지 않아요"
            : muted
              ? "이 대화의 알림 다시 켜기"
              : "이 대화의 알림 끄기"
        }
        pressed={muted}
        disabled={save.isPending}
        onClick={() => change(muted ? "INHERIT" : "MUTE")}
      />
      {failed && (
        <ConfirmDialog
          title="이 대화의 알림 설정을 바꿀까요?"
          confirm="다시 시도"
          destructive={false}
          pending={save.isPending}
          error={save.isError ? dmError(save.error) : undefined}
          close={() => setFailed(undefined)}
          submit={() => change(failed)}
        />
      )}
    </>
  );
}

function BlockButton({
  person,
  dismiss,
}: {
  person: Friend;
  dismiss: () => void;
}) {
  const blocks = useBlocks();
  const unblock = useSetBlocked(false);
  const [asking, setAsking] = useState(false);
  const blocked = blocks.data?.items.some((b) => b.userId === person.userId);
  const release = () =>
    unblock.mutate(person.userId, {
      onSuccess: () => setAsking(false),
      onError: () => setAsking(true),
    });
  return (
    <>
      <Tool
        icon={<Ban size={17} aria-hidden="true" />}
        label={blocked ? "차단 해제" : "차단"}
        // 조회에 실패해도 차단은 할 수 있게 둔다. 이미 차단했어도 결과는 같다.
        disabled={blocks.isPending || unblock.isPending}
        onClick={() => {
          dismiss();
          if (blocked) release();
          else setAsking(true);
        }}
      />
      {asking &&
        (unblock.isError || unblock.isPending ? (
          <ConfirmDialog
            title="차단을 해제할까요?"
            confirm="다시 시도"
            destructive={false}
            pending={unblock.isPending}
            error={unblock.isError ? dmError(unblock.error) : undefined}
            close={() => {
              unblock.reset();
              setAsking(false);
            }}
            submit={release}
          />
        ) : (
          <BlockDialog person={person} close={() => setAsking(false)} />
        ))}
    </>
  );
}

/** 내가 차단한 상대면 입력창 자리에 이유와 해제 단추를 보인다. */
export function BlockedNotice({ person }: { person: Friend }) {
  const unblock = useSetBlocked(false);
  return (
    <div className="chat-readonly">
      <LockKeyhole size={15} aria-hidden="true" />
      <span role={unblock.isError ? "alert" : undefined}>
        {unblock.isError ? dmError(unblock.error) : "차단한 사용자예요."}
      </span>
      <button
        type="button"
        disabled={unblock.isPending}
        onClick={() => unblock.mutate(person.userId)}
      >
        {unblock.isError ? "다시 시도" : "차단 해제"}
      </button>
    </div>
  );
}

export function DmNotice() {
  const notice = useDmNotice();
  return (
    notice && (
      <div className="pp-alert dm-notice" role="status">
        {notice}
      </div>
    )
  );
}
