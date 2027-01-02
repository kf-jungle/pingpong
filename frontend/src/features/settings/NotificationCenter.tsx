import { useDisplay } from "../../shared/display/language";
import { Link, useNavigate } from "react-router";
import {
  useEffectEvent,
  useEffect,
  useState,
  useRef,
  useLayoutEffect,
  useId,
} from "react";
import {
  Bell,
  BellOff,
  Check,
  ChevronDown,
  MessageSquareDot,
} from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";

import {
  preferences,
  inherited,
  type Preferences,
  type Target,
} from "./notifications";
import {
  desktopEnabled,
  deviceKey,
  listen,
  type Popup,
} from "./notificationStream";
import "./notifications.css";

import type { listMembers } from "../moderation/memberApi";
import { receivePresence, refreshPresence } from "../presence/presence";
import { dmPath } from "../dm/dmApi";
import { refreshDms, watchDms } from "../dm/useDms";
import { usePreferences, useSettingsEditor } from "./usePreferences";
function permission() {
  return typeof Notification === "undefined"
    ? "unsupported"
    : Notification.permission;
}
function Permission({ user }: { user: string }) {
  const { t } = useDisplay();
  const [state, setState] = useState(permission);
  const [hidden, hide] = useState(() => {
    try {
      return !!localStorage.getItem(deviceKey(user) + ":asked");
    } catch {
      return true;
    }
  });
  if (hidden || state !== "default" || !desktopEnabled(user)) return null;
  function dismiss() {
    hide(true);
    try {
      localStorage.setItem(deviceKey(user) + ":asked", "1");
    } catch {
      return;
    }
  }
  return (
    <aside className="pp-alert" aria-label={t("데스크톱 알림 권한")}>
      {t("게임 중에도 새 메시지 알림을 받으시겠어요?")}
      <button
        onClick={async () => {
          try {
            setState(await Notification.requestPermission());
          } finally {
            dismiss();
          }
        }}
      >
        {t("알림 허용")}
      </button>
      <button onClick={dismiss}>{t("나중에")}</button>
    </aside>
  );
}

export function NotificationCenter() {
  const navigate = useNavigate();
  const openDirect = useEffectEvent((id: string) => {
    void navigate(dmPath(id));
  });
  const { query, member } = usePreferences();
  const client = useQueryClient();
  const user = query.data?.userId;
  const [toast, setToast] = useState<(Popup & { owner: string }) | null>(null);
  const nickname = member?.nickname;
  useEffect(() => {
    if (!user || typeof WebSocket === "undefined") return;
    const queryKey = ["notification-settings", user];
    const refresh = () =>
      client.fetchQuery({
        queryKey,
        queryFn: ({ signal }) => preferences(undefined, signal),
        staleTime: 0,
      });
    const sync = (e: StorageEvent) => {
      if (e.key === deviceKey(user) + ":updated")
        void client.invalidateQueries({ queryKey });
    };
    window.addEventListener("storage", sync);
    const stop = listen(
      user,
      (purpose) => {
        const state = client.getQueryState<Preferences>(queryKey);
        // 다른 탭의 저장으로 시작된 재조회도 실패하면 이전 설정으로 알리지 않는다.
        if (
          purpose === "popup" &&
          (state?.status !== "success" ||
            state.isInvalidated ||
            state.fetchStatus !== "idle")
        )
          return;
        return state?.data;
      },
      refresh,
      (popup) => setToast({ ...popup, owner: user }),
      (server, id) => {
        if (id === user) return nickname;
        const roster = client.getQueryData<
          Awaited<ReturnType<typeof listMembers>>
        >(["chat-members", user, server]);
        return roster?.members.find((m) => m.userId === id)?.nickname;
      },
      (channel) => openDirect(channel),
      (channel) => {
        // 그룹에서 나가면 서버는 알림 끄기도 지운다. 다시 초대된 뒤의 글이 남은 설정 때문에 빠지지 않게 한다.
        const saved = client.getQueryData<Preferences>(queryKey);
        if (channel && saved?.mutedDms.includes(channel))
          void client.invalidateQueries({ queryKey });
        void refreshDms(client, user, channel);
      },
      (key) => setToast((old) => (old?.key === key ? null : old)),
      {
        opened: () => refreshPresence(client, user),
        received: (value) => receivePresence(client, user, value),
      },
    );
    const unwatch = watchDms(client, user);
    return () => {
      stop();
      unwatch();
      window.removeEventListener("storage", sync);
    };
  }, [client, user, nickname]);
  useEffect(() => {
    if (toast) {
      const id = setTimeout(() => setToast(null), 4000);
      return () => clearTimeout(id);
    }
  }, [toast]);
  if (!user) return null;
  return (
    <>
      {toast?.owner === user ? (
        <div className="pp-alert" role="status">
          <MessageSquareDot size={18} aria-hidden="true" />
          <div className="notify-preview">
            {toast.title && <strong>{toast.title}</strong>}
            {toast.directChannel ? (
              <Link
                to={dmPath(toast.directChannel)}
                onClick={() => setToast(null)}
              >
                {toast.body}
              </Link>
            ) : (
              <span>{toast.body}</span>
            )}
          </div>
        </div>
      ) : (
        <Permission key={user} user={user} />
      )}
    </>
  );
}

const labels = { ALL: "모든 메시지", MENTIONS: "멘션만", MUTE: "무음" };
type Mode = Preferences["mode"];
type PickerProps = {
  label: string;
  mode: Mode;
  override?: boolean;
  channel?: string;
  saving: boolean;
  error?: boolean;
  choose: (value: Mode | "INHERIT", close: () => void) => void;
};

function ModePicker({
  label,
  mode,
  override,
  channel,
  saving,
  error,
  choose,
}: PickerProps) {
  const { t } = useDisplay();
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const Icon = mode === "MUTE" ? BellOff : Bell;
  const quick = channel !== undefined;
  useLayoutEffect(() => {
    const button = trigger.current;
    const menu = panel.current;
    if (!open || !button || !menu) return;
    function position() {
      if (!button || !menu) return;
      const r = button.getBoundingClientRect();
      if (r.bottom <= 0 || r.top >= innerHeight) {
        menu.hidePopover();
        return;
      }
      const width = Math.min(
        quick ? Math.max(r.width, 200) : r.width,
        innerWidth - 16,
      );
      menu.style.width = width + "px";
      menu.style.left =
        Math.max(8, Math.min(innerWidth - 8 - width, r.right - width)) + "px";
      const below = innerHeight - r.bottom - 13;
      const above = r.top - 13;
      const up = below < menu.scrollHeight + 2 && above > below;
      menu.style.maxHeight = Math.max(0, up ? above : below) + "px";
      menu.style.top =
        (up ? r.top - menu.offsetHeight - 5 : r.bottom + 5) + "px";
      menu.dataset.side = up ? "top" : "bottom";
    }
    position();
    const observer = new ResizeObserver(position);
    observer.observe(menu);
    observer.observe(button);
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position, true);
    };
  }, [open, quick]);

  function close() {
    if (panel.current?.matches(":popover-open")) {
      panel.current.hidePopover();
      trigger.current?.focus({ preventScroll: true });
    }
  }
  function select(value: Mode | "INHERIT") {
    if (saving) return;
    if (value === mode && override !== false) close();
    else choose(value, close);
  }
  return (
    <>
      <button
        type="button"
        ref={trigger}
        className={quick ? "chat-notifications" : "notify-select"}
        aria-label={t(label)}
        aria-description={t(labels[mode])}
        aria-controls={id}
        aria-expanded={open}
        title={quick ? t(label) + " · " + t(labels[mode]) : undefined}
        popoverTarget={id}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            panel.current?.showPopover();
          }
        }}
      >
        {quick && <Icon size={17} aria-hidden="true" />}
        <span>{t(labels[mode])}</span>
        <ChevronDown size={quick ? 14 : 16} aria-hidden="true" />
      </button>
      <div
        ref={panel}
        id={id}
        className="notify-options"
        role="group"
        aria-label={t(label)}
        popover="auto"
        onBeforeToggle={(e) => setOpen(e.newState === "open")}
        onToggle={(e) => {
          if (
            e.newState === "open" &&
            !e.currentTarget.contains(document.activeElement)
          ) {
            e.currentTarget
              .querySelector<HTMLButtonElement>('[aria-pressed="true"]')
              ?.focus({ preventScroll: true });
          }
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.stopPropagation();
            close();
            return;
          }
          if (e.key === "Tab") {
            e.currentTarget.hidePopover();
            return;
          }
          if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
          e.preventDefault();
          const choices = Array.from(
            e.currentTarget.querySelectorAll("button"),
          );
          const index = choices.findIndex((b) => b === document.activeElement);
          const next =
            e.key === "Home"
              ? 0
              : e.key === "End"
                ? choices.length - 1
                : (index + choices.length + (e.key === "ArrowUp" ? -1 : 1)) %
                  choices.length;
          choices[next]?.focus();
        }}
      >
        {quick && (
          <strong>
            # {channel} {t("알림")}
          </strong>
        )}
        {(Object.keys(labels) as Mode[]).map((value) => (
          <button
            type="button"
            key={value}
            aria-pressed={mode === value}
            aria-disabled={saving}
            onClick={() => select(value)}
          >
            {t(labels[value])}
            {mode === value && <Check size={16} aria-hidden="true" />}
          </button>
        ))}
        {override && (
          <button
            type="button"
            className="notify-reset"
            aria-disabled={saving}
            onClick={() => select("INHERIT")}
          >
            {t("기본값으로 복원")}
          </button>
        )}
        {error && (
          <p role="alert">{t("저장하지 못했어요. 다시 선택해 주세요.")}</p>
        )}
      </div>
    </>
  );
}

function Device({ user }: { user: string }) {
  const { t } = useDisplay();
  const [on, setOn] = useState(() => desktopEnabled(user));
  const [state, setState] = useState(permission);
  const [failure, fail] = useState(false);
  useEffect(() => {
    const sync = () => {
      setState(permission());
      setOn(desktopEnabled(user));
    };
    window.addEventListener("focus", sync);
    return () => window.removeEventListener("focus", sync);
  }, [user]);
  return (
    <>
      <label>
        <input
          type="checkbox"
          checked={on}
          onChange={(e) => {
            try {
              localStorage.setItem(
                deviceKey(user),
                e.target.checked ? "on" : "off",
              );
              setOn(e.target.checked);
              fail(false);
            } catch {
              fail(true);
            }
          }}
        />{" "}
        {t("이 기기에서 데스크톱 알림 받기")}
      </label>
      {failure && <p role="alert">{t("기기 설정을 저장하지 못했어요.")}</p>}
      {on && state === "default" && (
        <button
          className="btn"
          onClick={async () => setState(await Notification.requestPermission())}
        >
          {t("알림 권한 요청")}
        </button>
      )}
      {on && state === "denied" && (
        <p>{t("브라우저 또는 기기 설정에서 알림을 허용해 주세요.")}</p>
      )}
      {on && state === "unsupported" && (
        <p>{t("이 기기에서는 시스템 알림을 사용할 수 없어요.")}</p>
      )}
    </>
  );
}

export function ChannelNotifications({ target }: { target: Target }) {
  const { t } = useDisplay();
  const { p, save } = useSettingsEditor();
  if (!p || !target.channelId) return null;
  return (
    <ModePicker
      label={t("이 채널 알림")}
      channel={target.channelName ?? "채널"}
      mode={target.mode ?? inherited(p, target)}
      override={!!target.mode}
      saving={save.isPending}
      error={save.isError}
      choose={(mode, close) =>
        save.mutate(
          { mode, channelId: target.channelId! },
          { onSuccess: close },
        )
      }
    />
  );
}
export function NotificationSettings() {
  const { t: tr } = useDisplay();
  const { member, query, p, save } = useSettingsEditor();
  if (!member) return <p>{tr("로그인하면 알림을 설정할 수 있어요.")}</p>;
  if (!p)
    return query.isError ? (
      <div role="alert">
        {tr("알림 설정을 불러오지 못했어요.")}{" "}
        <button onClick={() => void query.refetch()}>{tr("다시 시도")}</button>
      </div>
    ) : (
      <p role="status">{tr("알림 설정을 불러오는 중이에요.")}</p>
    );
  return (
    <div className="pg-s web-content">
      <div className="web-settings pp-notify">
        <fieldset disabled={save.isPending}>
          <legend>{tr("기본 알림")}</legend>
          <div className="notify-row">
            <span>{tr("받을 알림")}</span>
            <ModePicker
              label={tr("받을 알림")}
              mode={p.mode}
              saving={save.isPending}
              choose={(mode, close) => {
                close();
                save.mutate({ mode });
              }}
            />
          </div>
          <Device key={p.userId} user={p.userId} />
          <label>
            <input
              type="checkbox"
              checked={p.mentions}
              onChange={(e) => save.mutate({ mentions: e.target.checked })}
            />{" "}
            {tr("멘션 알림")}
          </label>
          <label className="notify-exception">
            <input
              type="checkbox"
              checked={p.allowMuted}
              disabled={!p.mentions}
              onChange={(e) =>
                save.mutate({ allowMentionsWhenMuted: e.target.checked })
              }
            />{" "}
            {tr("무음 채널에서도 선택한 멘션 알림 받기")}
          </label>
        </fieldset>
        {save.isError ? (
          <p role="alert">
            {tr("변경 사항을 저장하지 못했어요.")}{" "}
            <button onClick={() => save.mutate(save.variables)}>
              {tr("다시 시도")}
            </button>
          </p>
        ) : (
          <span role="status" className="notify-save">
            {save.isSuccess && <Check size={15} aria-hidden="true" />}
            {save.isPending
              ? tr("저장 중…")
              : save.isSuccess
                ? tr("저장했어요.")
                : tr("변경하면 자동으로 저장돼요.")}
          </span>
        )}
        <fieldset className="notify-channels" disabled={save.isPending}>
          <legend>{tr("서버와 채널")}</legend>
          <p className="mut">
            {tr("채널별 알림을 따로 정하면 서버 설정보다 우선해요.")}
          </p>
          {!p.targets.length && <p>{tr("가입한 서버가 없어요.")}</p>}
          {p.targets.map((t) => (
            <div
              key={JSON.stringify([t.serverId, t.channelId])}
              className={
                t.channelId
                  ? "notify-row notify-channel"
                  : "notify-row notify-server"
              }
            >
              <span>
                {t.channelId ? (
                  "# " + t.channelName
                ) : (
                  <>
                    <strong>{t.serverName}</strong>
                    {t.mentionMask != null && (
                      <span className="server-mentions">
                        {[tr("개인 멘션"), tr("역할 멘션"), "@everyone"].map(
                          (label, i) => (
                            <label key={label}>
                              <input
                                type="checkbox"
                                disabled={!p.mentions}
                                checked={!!((t.mentionMask ?? 7) & (1 << i))}
                                onChange={() =>
                                  save.mutate({
                                    serverId: t.serverId,
                                    mentionMask:
                                      (t.mentionMask ?? 7) ^ (1 << i),
                                  })
                                }
                              />
                              {label}
                            </label>
                          ),
                        )}
                      </span>
                    )}
                  </>
                )}
              </span>
              <ModePicker
                label={[t.serverName, t.channelName, tr("알림")]
                  .filter(Boolean)
                  .join(" ")}
                mode={t.mode ?? inherited(p, t)}
                override={!!t.mode}
                saving={save.isPending}
                choose={(mode, close) => {
                  close();
                  save.mutate({
                    mode,
                    ...(t.channelId
                      ? { channelId: t.channelId }
                      : { serverId: t.serverId }),
                  });
                }}
              />
            </div>
          ))}
        </fieldset>
      </div>
    </div>
  );
}
