import { useDisplay } from "../../shared/display/language";
import { useState } from "react";
import {
  useIsMutating,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { Link, Navigate } from "react-router";
import { Flag, Search, RotateCw } from "lucide-react";
import { useMember } from "../account/account";
import { ReportDialog, type ReportTarget } from "./ReportDialog";
import { ApiError } from "../../shared/api/client";
import { changeAdmin, listMembers, memberPathId } from "./memberApi";
import { trackPresence } from "../presence/presence";
import { PresenceLabel } from "../presence/PresenceLabel";
import "./serverMembers.css";
import { ServerRoles } from "./ServerRoles";

const roles = { owner: "소유자", admin: "관리자", member: "멤버" };

function message(error: unknown) {
  switch (error instanceof ApiError ? error.code : undefined) {
    case "FORBIDDEN":
      return "이 작업을 할 권한이 없어요.";
    case "NOT_FOUND":
      return "해당 멤버를 찾을 수 없어요.";
    case "INVALID_RESPONSE":
      return "서버 응답을 확인할 수 없어요.";
    default:
      return "서버에 연결할 수 없어요. 잠시 후 다시 시도해 주세요.";
  }
}

export function ServerMembers({
  serverId,
  showRoles = false,
}: {
  serverId: string;
  showRoles?: boolean;
}) {
  const { t } = useDisplay();
  const valid = memberPathId.safeParse(serverId).success;
  return (
    <main className="cr-ui server-members">
      <header>
        <Link to="/screens/home">
          <img src="/wordmark.svg" alt={t("PingPong 홈")} width="108" />
        </Link>
        <h1>{showRoles ? t("역할 관리") : t("멤버 관리")}</h1>
        {valid && (
          <Link
            to={
              "/screens/" +
              (showRoles ? "members" : "roles") +
              "?server_id=" +
              encodeURIComponent(serverId)
            }
          >
            {showRoles ? t("멤버 관리") : t("역할 관리")}
          </Link>
        )}
      </header>
      {!valid ? (
        <p role="alert">{t("서버를 먼저 선택해 주세요.")}</p>
      ) : showRoles ? (
        <ServerRoles serverId={serverId} />
      ) : (
        <MemberList serverId={serverId} />
      )}
    </main>
  );
}

function MemberList({ serverId }: { serverId: string }) {
  const { t } = useDisplay();
  const viewerId = useMember()?.userId;
  const [report, setReport] = useState<{
    viewerId: string;
    serverId: string;
    target: ReportTarget;
  } | null>(null);
  // 명단을 다시 마운트하면 로그인 만료 응답이 사라지므로 신고 창만 닫는다.
  if (report && (report.viewerId !== viewerId || report.serverId !== serverId))
    setReport(null);
  const [filter, setFilter] = useState("");
  const client = useQueryClient();
  const queryKey = ["server-members", serverId];
  const roster = useQuery({
    queryKey,
    queryFn: async ({ signal }) => {
      const latest = trackPresence();
      const found = await listMembers(serverId, signal);
      return { ...found, members: latest(found.members) };
    },
    networkMode: "always",
    retry: false,
    gcTime: 0,
  });
  const mutationKey = ["change-admin", serverId];
  const saving = useIsMutating({ mutationKey }) > 0;
  const change = useMutation({
    mutationKey,
    mutationFn: ({ userId, assign }: { userId: string; assign: boolean }) =>
      changeAdmin(serverId, userId, assign),
    networkMode: "always",
    // 응답이 끊겨도 변경이 반영됐을 수 있어 자동으로 다시 쓰지 않고 서버 명단을 확인한다.
    onSettled: async (_, error) => {
      if (error instanceof ApiError && error.code === "LOGIN_REQUIRED") return;
      await client.cancelQueries({ queryKey });
      await client.invalidateQueries({ queryKey });
    },
  });
  // 같은 서버를 곧바로 다시 열어도 이전 세션의 명단이나 만료 응답을 사용하지 않는다.
  const { data, isFetching } = roster;
  const error = roster.isFetchedAfterMount ? roster.error : null;
  if (
    [error, change.error].some(
      (e) => e instanceof ApiError && e.code === "LOGIN_REQUIRED",
    )
  )
    return <Navigate to="/screens/login" replace />;
  if (error)
    return (
      <>
        <p role="alert">
          {t("멤버 목록을 불러오지 못했어요.")} {t(message(error))}
        </p>
        <button disabled={isFetching} onClick={() => void roster.refetch()}>
          {t("다시 시도")}
        </button>
      </>
    );
  if (!data || !roster.isFetchedAfterMount)
    return <p role="status">{t("멤버 목록을 불러오는 중이에요.")}</p>;

  const keyword = filter.trim().toLowerCase();
  const visible = data.members.filter((m) =>
    (m.nickname + "#" + m.tag).toLowerCase().includes(keyword),
  );
  const busy = saving || isFetching;
  return (
    <>
      <div className="cr-actions">
        <h2>
          {data.serverName}{" "}
          <small>
            {data.members.length}
            {t("명")}
          </small>
        </h2>
        <button
          disabled={busy}
          onClick={() => {
            change.reset();
            void roster.refetch();
          }}
        >
          <RotateCw size={16} aria-hidden="true" />
          {t("새로고침")}
        </button>
      </div>
      <label>
        <Search size={18} aria-hidden="true" />
        <input
          type="search"
          aria-label={t("이름이나 번호로 찾기")}
          placeholder={t("이름이나 번호로 찾기")}
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
      </label>
      {busy ? (
        <p role="status">
          {saving ? t("권한을 변경하고 있어요.") : t("목록을 갱신하고 있어요.")}
        </p>
      ) : change.error ? (
        <p role="alert">
          {t(message(change.error))} {t("최신 목록을 확인해 주세요.")}
        </p>
      ) : change.isSuccess ? (
        <p role="status">{t("관리자 권한 변경 후 목록을 갱신했어요.")}</p>
      ) : (
        <small>
          {t("서버 소유자만 관리자를 지정하거나 권한을 회수할 수 있어요.")}
        </small>
      )}
      <ul aria-label={t("서버 멤버")} aria-busy={busy}>
        {visible.map(({ userId, nickname, tag, role, status }) => {
          const assign = role === "member";
          const action = assign ? "관리자 지정" : "관리자 회수";
          return (
            <li key={userId}>
              <span>
                <b>{nickname}</b> <small>#{tag}</small>
              </span>
              <small>
                <PresenceLabel status={status} />
              </small>
              <span className={"member-role member-role-" + role}>
                {t(roles[role])}
              </span>
              {data.canAssignAdmin && role !== "owner" && (
                <button
                  disabled={busy}
                  aria-label={nickname + "#" + tag + " " + t(action)}
                  onClick={() => {
                    if (client.isMutating({ mutationKey })) return;
                    if (
                      window.confirm(
                        assign
                          ? t(
                              "{0}#{1} 님의 관리자 권한을 부여할까요?",
                              nickname,
                              tag,
                            )
                          : t(
                              "{0}#{1} 님의 관리자 권한을 회수할까요?",
                              nickname,
                              tag,
                            ),
                      )
                    )
                      change.mutate({ userId, assign });
                  }}
                >
                  {t(action)}
                </button>
              )}
              {viewerId && userId !== viewerId && (
                <button
                  type="button"
                  className="member-report"
                  aria-haspopup="dialog"
                  aria-label={nickname + "#" + tag + " " + t("계정 신고")}
                  title={t("계정 신고")}
                  onClick={() =>
                    setReport({
                      viewerId,
                      serverId,
                      target: {
                        kind: "USER",
                        id: userId,
                        label: nickname + "#" + tag,
                      },
                    })
                  }
                >
                  <Flag size={16} aria-hidden="true" />
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {report && (
        <ReportDialog target={report.target} close={() => setReport(null)} />
      )}
      {!visible.length && <p role="status">{t("검색 결과가 없어요.")}</p>}
    </>
  );
}
