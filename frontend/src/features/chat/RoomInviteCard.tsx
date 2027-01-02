import { useDisplay } from "../../shared/display/language";
import { useId, useLayoutEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocation, useNavigate } from "react-router";
import { RefreshCw } from "lucide-react";
import { currentMember } from "../account/account";
import { useInvitation } from "../onboarding/invitation";
import type { RoomInvite } from "./messageApi";
import { latestInvite, resolveInvite } from "./roomInviteApi";

const labels = {
  ACTIVE: "참여 가능",
  FULL: "정원이 찼어요",
  EXPIRED: "만료된 초대",
  REVOKED: "사용할 수 없는 초대",
};

export function RoomInviteCard({
  invite,
  mine,
  owner,
}: {
  invite: RoomInvite;
  mine: boolean;
  owner: string;
}) {
  const { t } = useDisplay();
  const { inviteId, roomName } = invite;
  const titleId = useId();
  const client = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const pending = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const element = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(
    () => typeof IntersectionObserver === "undefined",
  );
  useLayoutEffect(() => {
    if (!element.current || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([item]) =>
      setVisible(item.isIntersecting),
    );
    observer.observe(element.current);
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(
    () => () => {
      pending.current?.abort();
      pending.current = null;
    },
    [owner, inviteId],
  );
  const queryKey = ["room-invite-status", owner, inviteId];
  const status = useQuery({
    queryKey,
    queryFn: ({ signal }) => latestInvite(inviteId, signal),
    enabled: !mine && visible && !busy,
    retry: false,
    gcTime: 0,
    staleTime: 15_000,
  });
  async function join() {
    if (pending.current || currentMember()?.userId !== owner) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setFailed(false);
    try {
      const result = await resolveInvite(inviteId, controller.signal);
      if (controller.signal.aborted || currentMember()?.userId !== owner)
        return;
      if (result.status !== "ACTIVE") {
        client.setQueryData(queryKey, { status: result.status });
        return;
      }
      useInvitation.setState({
        pending: { code: result.code, originKey: location.key },
        failure: null,
      });
      void navigate("/rooms/join", { state: { inviteFrom: location.key } });
    } catch {
      if (!controller.signal.aborted) setFailed(true);
    } finally {
      if (pending.current === controller) {
        pending.current = null;
        setBusy(false);
      }
    }
  }
  const state = status.data?.status;
  const unavailable = status.isError || failed;
  const closed = !unavailable && (state === "EXPIRED" || state === "REVOKED");
  const checking = status.isFetching || status.isPending || busy;
  const retry = unavailable || state === "FULL";
  const actionable = !mine && !closed;
  const label = mine
    ? t("파티 초대를 보냈어요")
    : checking && !closed
      ? t("초대 확인 중…")
      : unavailable
        ? t("초대를 확인하지 못했어요")
        : state && t(labels[state]);

  function activate() {
    if (checking) return;
    if (retry) {
      setFailed(false);
      void status.refetch();
    } else if (state === "ACTIVE") {
      void join();
    }
  }

  return (
    <div
      className="chat-invite"
      ref={element}
      role="group"
      aria-labelledby={titleId}
      data-closed={closed || undefined}
      data-ready={
        (actionable && !checking && !retry && state === "ACTIVE") || undefined
      }
    >
      {actionable && (
        <div className="invite-caption">{t("파티에 초대받았어요")}</div>
      )}
      <div className="invite-content">
        <img src="/pingpong.svg" width={52} height={52} alt="" />
        <div className="invite-info">
          <bdi className="invite-title" id={titleId}>
            {roomName}
          </bdi>
          <span role="status">{label}</span>
        </div>
        {actionable && (
          <button
            className={retry ? undefined : "invite-join"}
            type="button"
            aria-describedby={titleId}
            aria-disabled={checking}
            onClick={activate}
          >
            {retry && <RefreshCw size={14} aria-hidden="true" />}
            {retry ? t("다시 확인") : t("참여")}
          </button>
        )}
      </div>
    </div>
  );
}
