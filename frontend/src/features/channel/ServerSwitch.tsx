import { useDisplay } from "../../shared/display/language";
import { useEffect, useId, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  Compass,
  Flag,
  House,
  Plus,
  Settings,
  UserPlus,
  Users,
} from "lucide-react";
import { Link, useLocation } from "react-router";
import { useMember } from "../account/account";
import { ReportDialog } from "../moderation/ReportDialog";
import { serverPath as serverScreen } from "../workspace/serverRooms";
import { Retry } from "./Retry";
import { serverPath, useServers, type OpenServer } from "./serverApi";
import "./servers.css";

/** 맨 위 이름을 누르면 홈과 내 서버를 오간다. current가 null이면 홈이다. */
export function ServerSwitch({
  current,
}: {
  current: Pick<OpenServer, "serverId" | "name" | "rulesUnread"> | null;
}) {
  const { t: tr } = useDisplay();
  const unread = current?.rulesUnread && (
    <span className="server-dot">
      <span className="sr-only">{tr("바뀐 규칙이 있어요")}</span>
    </span>
  );
  const servers = useServers();
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLElement>(null);
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const member = useMember();
  const { key } = useLocation();
  const [report, setReport] = useState<{
    userId: string;
    locationKey: string;
  } | null>(null);
  if (
    report &&
    (!current?.name ||
      report.userId !== member?.userId ||
      report.locationKey !== key)
  )
    setReport(null);
  useEffect(() => {
    if (!open) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    // 바깥을 누르거나 Tab으로 벗어나면 닫는다. 여는 버튼은 스스로 여닫는다.
    const leave = (event: Event) => {
      const target = event.target as Node;
      if (!menu.current?.contains(target) && !button.current?.contains(target))
        setOpen(false);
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
    <>
      <button
        type="button"
        ref={button}
        title={tr("서버 전환")}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen(!open)}
      >
        <img className="sy-mark" src="/pingpong.svg" alt="" />
        <b className="t">{current ? (current.name ?? tr("서버")) : tr("홈")}</b>
        {unread}
        <ChevronDown className="ic" aria-hidden="true" />
      </button>
      {open && (
        <nav
          className="sy-menu server-menu"
          id={id}
          ref={menu}
          aria-label={tr("서버 전환")}
        >
          <Link
            className="sy-item"
            to="/screens/home"
            aria-current={current ? undefined : "true"}
            onClick={close}
          >
            <House className="ic" aria-hidden="true" />
            <span className="t">{tr("홈 · 파티 찾기")}</span>
          </Link>
          <hr />
          {servers.isPending && <p role="status">{tr("불러오는 중…")}</p>}
          {servers.isError && (
            <Retry
              text={tr("서버 목록을 불러오지 못했어요.")}
              retry={() => void servers.refetch()}
            />
          )}
          {servers.data?.length === 0 && <p>{tr("아직 서버가 없어요.")}</p>}
          {servers.data?.map((server) => {
            const chosen = server.serverId === current?.serverId;
            return (
              <Link
                className="sy-item"
                key={server.serverId}
                to={serverPath(server.serverId)}
                // 휴대폰은 메뉴가 접혀 있어 고른 서버의 채널이 보이지 않는다.
                state={{ openMenu: true }}
                aria-current={chosen ? "true" : undefined}
                onClick={close}
              >
                <Users className="ic" aria-hidden="true" />
                <span className="t">{server.name}</span>
                {chosen && <Check className="ic" aria-hidden="true" />}
              </Link>
            );
          })}
          {current?.name && (
            <>
              <hr />
              <Link
                className="sy-item"
                to={serverScreen("server-options", current.serverId)}
                onClick={close}
              >
                <Settings className="ic" aria-hidden="true" />
                {tr("서버 설정 및 규칙")}
                {unread}
              </Link>
              <Link
                className="sy-item"
                to={serverScreen("server-invites", current.serverId)}
                onClick={close}
              >
                <UserPlus className="ic" aria-hidden="true" />
                {tr("서버에 초대")}
              </Link>
              {member && (
                <Link
                  className="sy-item"
                  to={serverScreen("members", current.serverId)}
                  onClick={close}
                >
                  <Users className="ic" aria-hidden="true" />
                  멤버 관리
                </Link>
              )}
              {member && (
                <button
                  type="button"
                  className="sy-item"
                  aria-haspopup="dialog"
                  onClick={() => {
                    close();
                    button.current?.focus();
                    setReport({ userId: member.userId, locationKey: key });
                  }}
                >
                  <Flag className="ic" aria-hidden="true" />
                  {tr("서버 신고")}
                </button>
              )}
            </>
          )}
          <hr />
          <Link className="sy-item" to="/screens/server-create" onClick={close}>
            <Plus className="ic" aria-hidden="true" />
            {tr("서버 만들기")}
          </Link>
          <Link className="sy-item" to="/screens/explore" onClick={close}>
            <Compass className="ic" aria-hidden="true" />
            {tr("게임별 서버 찾기")}
          </Link>
        </nav>
      )}
      {report && current?.name && (
        <ReportDialog
          target={{ kind: "SERVER", id: current.serverId, label: current.name }}
          close={() => setReport(null)}
        />
      )}
    </>
  );
}
