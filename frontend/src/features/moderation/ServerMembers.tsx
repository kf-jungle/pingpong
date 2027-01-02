import { useDisplay } from "../../shared/display/language";
import { useState } from "react";
import {
  useIsMutating,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router";
import {
  ArrowLeft,
  Ban,
  Flag,
  Search,
  RotateCw,
  ShieldCheck,
  Users,
  LogOut,
  ShieldOff,
} from "lucide-react";
import type { Preferences } from "../settings/notifications";
import { serverPath } from "../channel/serverApi";
import { currentMember, useMember } from "../account/account";
import { ReportDialog, type ReportTarget } from "./ReportDialog";
import { ApiError } from "../../shared/api/client";
import { ModerationDialog, type ModerationTarget } from "./ModerationDialog";
import {
  moderate,
  type ModerationRequest,
  changeAdmin,
  listBans,
  listMembers,
  listRoleSettings,
  memberPathId,
} from "./memberApi";
import { trackPresence } from "../presence/presence";
import { PresenceLabel } from "../presence/PresenceLabel";
import "./serverMembers.css";
import { ServerRoles } from "./ServerRoles";

const roles = { owner: "소유자", admin: "관리자", member: "멤버" };

function message(error: unknown) {
  switch (error instanceof ApiError ? error.code : undefined) {
    case "FORBIDDEN":
      return "이 작업을 할 권한이 없어요.";
    case "MODERATION_CONFLICT":
      return "이미 처리됐거나 상태가 달라졌어요.";
    case "INVALID_REQUEST":
      return "조치와 기간, 사유를 확인해 주세요.";
    case "NOT_FOUND":
      return "해당 멤버를 찾을 수 없어요.";
    case "INVALID_RESPONSE":
      return "서버 응답을 확인할 수 없어요.";
    default:
      return "서버에 연결할 수 없어요. 잠시 후 다시 시도해 주세요.";
  }
}

function SettingsNav({
  serverId,
  showRoles = false,
  serverName,
  canModerate,
  viewingBans = false,
  saving = false,
}: {
  serverId: string;
  showRoles?: boolean;
  serverName?: string;
  canModerate?: boolean;
  viewingBans?: boolean;
  saving?: boolean;
}) {
  const { t } = useDisplay();
  const navigate = useNavigate();
  const query = new URLSearchParams({ server_id: serverId });
  const members = "/screens/members?" + query;
  return (
    <aside className="management-side">
      <div className="management-brand">
        <Link to="/screens/home">
          <img src="/wordmark.svg" alt={t("PingPong 홈")} width="110" />
        </Link>
        <Link to={serverPath(serverId)}>
          <ArrowLeft size={16} aria-hidden="true" />
          {t("서버로 돌아가기")}
        </Link>
      </div>
      <div className="management-context">
        <small>{t("서버 설정")}</small>
        <strong>{serverName}</strong>
      </div>
      <nav aria-label={t("서버 관리")}>
        {showRoles ? (
          <Link to={members}>
            <Users size={18} aria-hidden="true" />
            {t("멤버 관리")}
          </Link>
        ) : (
          <button
            type="button"
            disabled={saving}
            aria-current={!viewingBans ? "page" : undefined}
            onClick={() => {
              if (viewingBans) void navigate(members);
            }}
          >
            <Users size={18} aria-hidden="true" />
            {t("멤버 관리")}
          </button>
        )}
        <Link
          aria-current={showRoles ? "page" : undefined}
          to={"/screens/roles?" + query}
        >
          <ShieldCheck size={18} aria-hidden="true" />
          {t("역할 관리")}
        </Link>
        {canModerate && (
          <button
            type="button"
            disabled={saving}
            aria-current={viewingBans ? "page" : undefined}
            onClick={() => {
              if (!viewingBans) void navigate(members + "&view=bans");
            }}
          >
            <Ban size={18} aria-hidden="true" />
            {t("차단 목록")}
          </button>
        )}
      </nav>
    </aside>
  );
}

function RoleSettings({ serverId }: { serverId: string }) {
  const { t } = useDisplay();
  // 역할 화면에서 이미 읽은 명단만 구독한다. 메뉴를 위해 별도 요청을 보내지 않는다.
  const settings = useQuery({
    queryKey: ["server-roles", serverId],
    queryFn: ({ signal }) => listRoleSettings(serverId, signal),
    enabled: false,
    gcTime: 0,
  });
  const data =
    settings.isFetchedAfterMount && !settings.error ? settings.data : undefined;
  return (
    <>
      <SettingsNav
        showRoles
        serverId={serverId}
        serverName={data?.serverName}
        canModerate={data?.canModerate}
      />
      <div className="management-content">
        <h1>{t("역할 관리")}</h1>
        <ServerRoles serverId={serverId} />
      </div>
    </>
  );
}

function Avatar({ nickname }: { nickname: string }) {
  return (
    <span className="management-avatar" aria-hidden="true">
      {Array.from(nickname.trim())[0]}
    </span>
  );
}

export function ServerMembers({
  serverId,
  showRoles = false,
}: {
  serverId: string;
  showRoles?: boolean;
}) {
  const { t } = useDisplay();
  const viewerId = useMember()?.userId;
  if (!viewerId && !import.meta.env.DEV)
    return <Navigate to="/screens/login" replace />;
  const valid = memberPathId.safeParse(serverId).success;
  return (
    <main className="cr-ui server-members">
      {!valid ? (
        <p role="alert">{t("서버를 먼저 선택해 주세요.")}</p>
      ) : showRoles ? (
        <RoleSettings key={viewerId} serverId={serverId} />
      ) : (
        <MemberList key={viewerId} serverId={serverId} viewerId={viewerId} />
      )}
    </main>
  );
}

function MemberList({
  serverId,
  viewerId,
}: {
  serverId: string;
  viewerId?: string;
}) {
  const { t: tr, locale } = useDisplay();
  const [report, setReport] = useState<ReportTarget | null>(null);
  const [target, setTarget] = useState<ModerationTarget | null>(null);
  const [filter, setFilter] = useState("");
  const client = useQueryClient();
  const queryKey = ["server-members", serverId, viewerId];
  const roster = useQuery({
    queryKey,
    queryFn: async ({ signal }) => {
      const latest = trackPresence();
      const found = await listMembers(serverId, signal);
      return { ...found, members: latest(found.members) };
    },
    // 만료 뒤에는 서버가 확인한 상태로 해제 버튼과 종료 시각을 함께 갱신한다.
    refetchInterval: ({ state }) => {
      const now = Date.now();
      const next = state.data?.members.reduce((first, member) => {
        const until = member.timeoutUntil ? Date.parse(member.timeoutUntil) : 0;
        return until > now ? Math.min(first, until) : first;
      }, Infinity);
      return next && Number.isFinite(next)
        ? Math.min(next - now + 1000, 604801000)
        : false;
    },
    networkMode: "always",
    retry: false,
    gcTime: 0,
  });
  const [params] = useSearchParams();
  const showBans = params.get("view") === "bans";
  const viewingBans = !!(viewerId && showBans && roster.data?.canModerate);
  // 뒤로 가기와 권한 회수로 화면이 바뀌어도 이전 대상의 확인창과 입력이 남지 않게 한다.
  const view = !showBans ? "members" : viewingBans ? "bans" : "restricted";
  const [previousView, setPreviousView] = useState(view);
  if (previousView !== view) {
    setPreviousView(view);
    setTarget(null);
    setReport(null);
  }
  const banKey = ["server-bans", serverId, viewerId];
  const bans = useQuery({
    queryKey: banKey,
    queryFn: ({ signal }) => listBans(serverId, signal),
    enabled: viewingBans,
    networkMode: "always",
    retry: false,
    gcTime: 0,
  });
  const mutationKey = ["member-change", serverId, viewerId];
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
  const sanction = useMutation({
    mutationKey,
    mutationFn: (command: ModerationRequest) => {
      if (!viewerId) throw new ApiError("ACCOUNT_UNAVAILABLE", 0);
      return moderate(serverId, viewerId, command);
    },
    networkMode: "always",
    retry: false,
    gcTime: 0,
    onSettled: async (_, error, command) => {
      if (
        currentMember()?.userId !== viewerId ||
        (error instanceof ApiError && error.code === "LOGIN_REQUIRED")
      )
        return;
      if (command.action === "leave") {
        const servers = ["servers", viewerId];
        const settings = ["notification-settings", viewerId];
        // 탈퇴 전에 시작한 첫 조회가 새 목록을 덮지 않게 한다. 응답 유실 때도 두 목록을 확인한다.
        const keys = [servers, settings];
        await Promise.all(
          keys.map((key) =>
            client.cancelQueries({
              queryKey: key,
              predicate: (query) => !error || query.state.data === undefined,
            }),
          ),
        );
        if (!error) {
          // 재조회가 실패해도 탈퇴한 서버와 채널이 이전 캐시로 노출되지 않아야 한다.
          client.setQueryData<Preferences>(
            settings,
            (old) =>
              old && {
                ...old,
                targets: old.targets.filter((t) => t.serverId !== serverId),
              },
          );
          client.setQueryData<{ items: { serverId: string; name: string }[] }>(
            [...servers, "list"],
            (old) =>
              old && {
                ...old,
                items: old.items.filter((s) => s.serverId !== serverId),
              },
          );
          client.setQueriesData(
            { queryKey: [...servers, "detail", serverId] },
            null,
          );
        }
        await Promise.all(
          keys.map((key) => client.invalidateQueries({ queryKey: key })),
        );
        if (!error) return;
      }
      // 전송 결과가 모호해도 재집행하지 않고 최신 멤버와 차단 목록으로 확인한다.
      await Promise.all(
        [queryKey, banKey].map(async (key) => {
          await client.cancelQueries({ queryKey: key });
          await client.invalidateQueries({ queryKey: key });
        }),
      );
    },
  });
  if (sanction.isSuccess && sanction.variables.action === "leave")
    return <Navigate to="/screens/home" replace />;
  // 같은 서버를 곧바로 다시 열어도 이전 세션의 명단이나 만료 응답을 사용하지 않는다.
  const { data, isFetching } = roster;
  const error = roster.isFetchedAfterMount ? roster.error : null;
  if (
    [error, change.error, bans.error, sanction.error].some(
      (e) => e instanceof ApiError && e.code === "LOGIN_REQUIRED",
    )
  )
    return <Navigate to="/screens/login" replace />;
  if (error)
    return (
      <>
        <SettingsNav serverId={serverId} />
        <div className="management-content">
          <p role="alert">
            {tr("멤버 목록을 불러오지 못했어요.")} {tr(message(error))}
          </p>
          <button disabled={isFetching} onClick={() => void roster.refetch()}>
            {tr("다시 시도")}
          </button>
        </div>
      </>
    );
  if (!data || !roster.isFetchedAfterMount)
    return (
      <>
        <SettingsNav serverId={serverId} />
        <div className="management-content">
          <p role="status">{tr("멤버 목록을 불러오는 중이에요.")}</p>
        </div>
      </>
    );

  const keyword = filter.trim().toLowerCase();
  const visible = data.members.filter((m) =>
    (m.nickname + "#" + m.tag).toLowerCase().includes(keyword),
  );
  const busy = saving || isFetching || bans.isFetching;
  const self = data.members.find((m) => m.userId === viewerId);
  const selected = data.members.find((m) => m.userId === target?.userId);
  const banned = bans.data?.find((m) => m.userId === target?.userId);
  const available =
    target &&
    (target.kind === "unban"
      ? viewingBans &&
        !bans.error &&
        banned?.canUnban &&
        banned.bannedAt === target.bannedAt &&
        target.label === banned.nickname + "#" + banned.tag
      : target.kind === "leave"
        ? self && self.role !== "owner"
        : data.canModerate &&
          selected?.canModerate &&
          selected.role !== "owner" &&
          selected.userId !== viewerId &&
          target.label === selected.nickname + "#" + selected.tag &&
          target.timeoutUntil === selected.timeoutUntil);
  if (target && !available) setTarget(null);
  return (
    <>
      <SettingsNav
        serverId={serverId}
        serverName={data.serverName}
        canModerate={!!viewerId && data.canModerate}
        viewingBans={viewingBans}
        saving={saving}
      />
      <div className="management-content">
        <div className="management-header">
          <h1>
            {viewingBans ? tr("차단 목록") : tr("멤버 관리")}
            {!viewingBans ? (
              <small>
                {data.members.length}
                {tr("명")}
              </small>
            ) : (
              bans.isSuccess && (
                <small>
                  {bans.data.length}
                  {tr("명")}
                </small>
              )
            )}
          </h1>
          <div className="management-tools">
            {!viewingBans && (
              <label>
                <Search size={17} aria-hidden="true" />
                <input
                  type="search"
                  aria-label={tr("이름이나 번호로 찾기")}
                  placeholder={tr("이름이나 번호로 찾기")}
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                />
              </label>
            )}
            <button
              disabled={busy}
              onClick={() => {
                change.reset();
                sanction.reset();
                void roster.refetch();
                if (viewingBans) void bans.refetch();
              }}
            >
              <RotateCw size={16} aria-hidden="true" />
              {tr("새로고침")}
            </button>
          </div>
        </div>
        {sanction.isPending ? (
          <p className="moderation-notice" role="status">
            {tr("조치를 처리하고 있어요.")}
          </p>
        ) : sanction.isError ? (
          <p className="moderation-notice" role="alert">
            {tr(message(sanction.error))}{" "}
            {tr("최신 목록에서 처리 여부를 확인해 주세요.")}
          </p>
        ) : sanction.isSuccess ? (
          <p role="status" className="moderation-notice">
            {tr(
              "서버에 조치를 반영했어요. 통화 종료와 음성 발언 제한, 감사 로그는 아직 연동되지 않았어요.",
            )}
          </p>
        ) : null}
        {target && available && (
          <ModerationDialog
            target={target}
            serverName={data.serverName}
            busy={busy}
            close={() => setTarget(null)}
            submit={(command) => {
              if (
                !viewerId ||
                viewerId !== currentMember()?.userId ||
                busy ||
                client.isMutating({ mutationKey })
              )
                return;
              change.reset();
              setTarget(null);
              sanction.mutate(command);
            }}
          />
        )}
        {viewingBans ? (
          <section aria-label={tr("차단 목록")}>
            {bans.isFetching || bans.isPending ? (
              <p role="status">{tr("차단 목록을 불러오는 중이에요.")}</p>
            ) : bans.error ? (
              <>
                <p role="alert">
                  {tr("차단 목록을 불러오지 못했어요.")}{" "}
                  {tr(message(bans.error))}
                </p>
                <button onClick={() => void bans.refetch()}>
                  {tr("다시 시도")}
                </button>
              </>
            ) : !bans.data.length ? (
              <p className="management-empty" role="status">
                <ShieldOff size={28} aria-hidden="true" />
                {tr("차단한 멤버가 없어요.")}
              </p>
            ) : (
              <ul aria-label={tr("차단한 멤버")}>
                {bans.data.map((item) => (
                  <li key={item.userId}>
                    <span className="management-identity">
                      <Avatar nickname={item.nickname} />
                      <span>
                        <b>{item.nickname}</b> <small>#{item.tag}</small>
                        <br />
                        <small>
                          {new Date(item.bannedAt).toLocaleString(locale)}{" "}
                          {tr("차단")}
                        </small>
                      </span>
                    </span>
                    {item.canUnban && item.userId !== viewerId && (
                      <button
                        disabled={busy}
                        aria-haspopup="dialog"
                        aria-label={
                          item.nickname + "#" + item.tag + " " + tr("차단 해제")
                        }
                        onClick={() =>
                          setTarget({
                            kind: "unban",
                            bannedAt: item.bannedAt,
                            userId: item.userId,
                            label: item.nickname + "#" + item.tag,
                          })
                        }
                      >
                        {tr("차단 해제")}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        ) : (
          <>
            {sanction.isPending ? null : busy ? (
              <p role="status">
                {saving
                  ? tr("권한을 변경하고 있어요.")
                  : tr("목록을 갱신하고 있어요.")}
              </p>
            ) : change.error ? (
              <p role="alert">
                {tr(message(change.error))} {tr("최신 목록을 확인해 주세요.")}
              </p>
            ) : change.isSuccess ? (
              <p role="status">
                {tr("관리자 권한 변경 후 목록을 갱신했어요.")}
              </p>
            ) : (
              <small>
                {tr(
                  "서버 소유자만 관리자를 지정하거나 권한을 회수할 수 있어요.",
                )}
              </small>
            )}
            <div className="management-columns" aria-hidden="true">
              <span>{tr("이름")}</span>
              <span>{tr("역할")}</span>
              <span>{tr("관리")}</span>
            </div>
            <ul
              className="management-list"
              aria-label={tr("서버 멤버")}
              aria-busy={busy}
            >
              {visible.map(
                ({
                  userId,
                  nickname,
                  tag,
                  role,
                  status,
                  timeoutUntil,
                  canModerate,
                }) => {
                  const assign = role === "member";
                  const action = assign ? "관리자 지정" : "관리자 회수";
                  return (
                    <li key={userId}>
                      <span className="management-identity">
                        <Avatar nickname={nickname} />
                        <span>
                          <b>{nickname}</b> <small>#{tag}</small>{" "}
                          <small>
                            <PresenceLabel status={status} />
                          </small>
                          {timeoutUntil && (
                            <small className="member-timeout">
                              {tr("타임아웃 종료 시각 ·")}{" "}
                              {new Date(timeoutUntil).toLocaleString(locale)}
                            </small>
                          )}
                        </span>
                      </span>
                      <span className={"member-role member-role-" + role}>
                        {tr(roles[role])}
                      </span>
                      <div className="management-actions">
                        {data.canAssignAdmin && role !== "owner" && (
                          <button
                            disabled={busy}
                            aria-label={nickname + "#" + tag + " " + tr(action)}
                            onClick={() => {
                              if (client.isMutating({ mutationKey })) return;
                              sanction.reset();
                              if (
                                window.confirm(
                                  assign
                                    ? tr(
                                        "{0}#{1} 님의 관리자 권한을 부여할까요?",
                                        nickname,
                                        tag,
                                      )
                                    : tr(
                                        "{0}#{1} 님의 관리자 권한을 회수할까요?",
                                        nickname,
                                        tag,
                                      ),
                                )
                              )
                                change.mutate({ userId, assign });
                            }}
                          >
                            {tr(action)}
                          </button>
                        )}
                        {viewerId &&
                          data.canModerate &&
                          canModerate &&
                          role !== "owner" &&
                          viewerId !== userId && (
                            <button
                              disabled={busy}
                              aria-haspopup="dialog"
                              aria-label={
                                nickname + "#" + tag + " " + tr("제재")
                              }
                              onClick={() =>
                                setTarget({
                                  kind: "member",
                                  userId,
                                  label: nickname + "#" + tag,
                                  timeoutUntil,
                                })
                              }
                            >
                              {tr("제재")}
                            </button>
                          )}
                        {viewerId && userId !== viewerId && (
                          <button
                            type="button"
                            className="member-report"
                            aria-haspopup="dialog"
                            aria-label={
                              nickname + "#" + tag + " " + tr("계정 신고")
                            }
                            title={tr("계정 신고")}
                            onClick={() =>
                              setReport({
                                kind: "USER",
                                id: userId,
                                label: nickname + "#" + tag,
                              })
                            }
                          >
                            <Flag size={16} aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </li>
                  );
                },
              )}
            </ul>
            {self && self.role !== "owner" && (
              <button
                className="management-leave"
                disabled={busy}
                aria-haspopup="dialog"
                onClick={() =>
                  setTarget({
                    kind: "leave",
                    userId: self.userId,
                    label: data.serverName,
                  })
                }
              >
                <LogOut size={16} aria-hidden="true" />
                {tr("서버 나가기")}
              </button>
            )}
            {report && (
              <ReportDialog target={report} close={() => setReport(null)} />
            )}
            {!visible.length && (
              <p role="status">{tr("검색 결과가 없어요.")}</p>
            )}
          </>
        )}
      </div>
    </>
  );
}
