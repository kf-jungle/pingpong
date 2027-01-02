import { useDisplay } from "../../shared/display/language";
import { useState } from "react";
import {
  useIsMutating,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { Navigate } from "react-router";
import { ArrowDown, ArrowUp, Check, Plus, RotateCw } from "lucide-react";
import { ApiError } from "../../shared/api/client";
import {
  changeRole,
  deleteRole,
  listRoleSettings,
  saveRole,
  type Role,
  type RoleDetails,
} from "./memberApi";

function message(error: unknown) {
  switch (error instanceof ApiError ? error.code : undefined) {
    case "FORBIDDEN":
      return "이 작업을 할 권한이 없어요.";
    case "NOT_FOUND":
      return "역할이나 멤버를 찾을 수 없어요.";
    case "INVALID_REQUEST":
      return "역할 이름, 색상과 순서를 확인해 주세요.";
    case "INVALID_RESPONSE":
      return "서버 응답을 확인할 수 없어요.";
    default:
      return "서버에 연결할 수 없어요.";
  }
}

function RoleForm({
  role,
  busy,
  onSave,
  onCancel,
}: {
  role?: Role;
  busy: boolean;
  onSave: (details: Partial<RoleDetails>) => void;
  onCancel: () => void;
}) {
  const { t } = useDisplay();
  const [name, setName] = useState(role?.name ?? "");
  return (
    <form
      className="role-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim() || busy) return;
        const values = new FormData(e.currentTarget);
        const details: RoleDetails = {
          name: name.trim(),
          color: String(values.get("color")),
          manageMembers: values.has("members"),
          manageChannels: values.has("channels"),
          createInvites: values.has("invites"),
          manageGlossary: values.has("glossary"),
          manageMessages: values.has("messages"),
          pinMessages: values.has("pins"),
        };
        if (!role) return onSave(details);

        // 다른 화면에서 회수한 권한을 덮어쓰지 않도록 편집 시작 시점과 비교한다.
        const patch: Partial<RoleDetails> = {};
        if (details.name !== role.name) patch.name = details.name;
        if (details.color !== role.color.toLowerCase())
          patch.color = details.color;
        if (details.manageMembers !== role.manageMembers)
          patch.manageMembers = details.manageMembers;
        if (details.manageChannels !== role.manageChannels)
          patch.manageChannels = details.manageChannels;
        if (details.createInvites !== role.createInvites)
          patch.createInvites = details.createInvites;
        if (details.manageGlossary !== role.manageGlossary)
          patch.manageGlossary = details.manageGlossary;
        if (details.manageMessages !== role.manageMessages)
          patch.manageMessages = details.manageMessages;
        if (details.pinMessages !== role.pinMessages)
          patch.pinMessages = details.pinMessages;
        if (!Object.keys(patch).length) return onCancel();
        onSave(patch);
      }}
    >
      <fieldset disabled={busy}>
        <legend>{role ? t("역할 수정") : t("새 역할")}</legend>
        <div className="role-fields">
          <label>
            {t("역할 이름")}
            <input
              required
              maxLength={40}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t("예: 운영진")}
            />
          </label>
          <label>
            {t("역할 색상")}
            <input
              type="color"
              name="color"
              defaultValue={role?.color ?? "#6100ff"}
            />
          </label>
        </div>
        <div className="role-options">
          <label>
            <input
              type="checkbox"
              name="members"
              defaultChecked={role?.manageMembers}
            />
            {t("멤버 관리")}
          </label>
          <label>
            <input
              type="checkbox"
              name="channels"
              defaultChecked={role?.manageChannels}
            />
            {t("채널 관리")}
          </label>
          <label>
            <input
              type="checkbox"
              name="invites"
              defaultChecked={role?.createInvites}
            />
            {t("초대하기")}
          </label>
          <label>
            <input
              type="checkbox"
              name="glossary"
              defaultChecked={role?.manageGlossary}
            />
            {t("용어집 관리")}
          </label>
          <label>
            <input
              type="checkbox"
              name="messages"
              defaultChecked={role?.manageMessages}
              aria-describedby="message-permission-hint"
            />
            {t("메시지 관리")}
          </label>
          <label>
            <input
              type="checkbox"
              name="pins"
              defaultChecked={role?.pinMessages}
            />
            {t("메시지 고정")}
          </label>
        </div>
        <small id="message-permission-hint">
          {t(
            "메시지 관리를 켜면 읽을 수 있는 채널에서 자신과 같거나 낮은 역할의 멤버가 쓴 글을 삭제할 수 있어요.",
          )}
        </small>
        <div className="role-options">
          <button type="button" onClick={onCancel}>
            {t("취소")}
          </button>
          <button className="cr-primary" disabled={!name.trim()}>
            {t("저장")}
          </button>
        </div>
      </fieldset>
    </form>
  );
}

const permissionNames = {
  manageMembers: "멤버 관리",
  manageChannels: "채널 관리",
  createInvites: "초대하기",
  manageGlossary: "용어집 관리",
  manageMessages: "메시지 관리",
  pinMessages: "메시지 고정",
};
/** 맡은 역할 중 하나라도 허용하는 권한을 모두 적는다. */
function permissions(roles: RoleDetails[], admin = false) {
  const keys = Object.keys(permissionNames) as (keyof typeof permissionNames)[];
  return (
    keys
      .filter(
        (key) =>
          (admin && key !== "manageMessages" && key !== "pinMessages") ||
          roles.some((role) => role[key]),
      )
      .map((key) => permissionNames[key])
      .join(" · ") || "관리 권한 없음"
  );
}

function Dot({ color }: { color: string }) {
  return (
    <span
      aria-hidden="true"
      className="role-dot"
      style={{ backgroundColor: color }}
    />
  );
}

export function ServerRoles({ serverId }: { serverId: string }) {
  const { t } = useDisplay();
  const [editing, setEditing] = useState<Role | "create" | null>(null);
  const client = useQueryClient();
  const queryKey = ["server-roles", serverId];
  const settings = useQuery({
    queryKey,
    queryFn: ({ signal }) => listRoleSettings(serverId, signal),
    gcTime: 0,
    networkMode: "always",
    retry: false,
  });
  const mutationKey = ["change-roles", serverId];
  const saving = useIsMutating({ mutationKey }) > 0;
  const change = useMutation({
    mutationKey,
    networkMode: "always",
    mutationFn: (action: () => Promise<unknown>) => action(),
    onSettled: async (_, error) => {
      if (error instanceof ApiError && error.code === "LOGIN_REQUIRED") return;
      // 응답을 잃은 경우에도 쓰기는 반복하지 않고 변경 결과를 다시 확인한다.
      await client.cancelQueries({ queryKey });
      await client.invalidateQueries({ queryKey });
    },
  });
  const { data, isFetching } = settings;
  const error = settings.isFetchedAfterMount ? settings.error : null;
  if (
    [error, change.error].some(
      (e) => e instanceof ApiError && e.code === "LOGIN_REQUIRED",
    )
  )
    return <Navigate to="/screens/login" replace />;
  function refresh() {
    setEditing(null);
    change.reset();
    void settings.refetch();
  }
  if (error)
    return (
      <>
        <p role="alert">
          {t("역할을 불러오지 못했어요.")} {t(message(error))}
        </p>
        <button disabled={isFetching} onClick={refresh}>
          {t("다시 시도")}
        </button>
      </>
    );
  if (!data || !settings.isFetchedAfterMount)
    return <p role="status">{t("역할을 불러오고 있어요.")}</p>;
  const { roles, members, canAssignAdmin: owner } = data;
  const busy = saving || isFetching;
  const original = editing && editing !== "create" ? editing : undefined;
  const current = roles.find((r) => r.roleId === original?.roleId);
  const formOpen = owner && (editing === "create" || !!current);
  const locked = busy || formOpen;
  function update(action: () => Promise<unknown>) {
    if (busy || client.isMutating({ mutationKey })) return;
    setEditing(null);
    change.mutate(action);
  }
  function editor(role?: Role) {
    return (
      <RoleForm
        key={role?.roleId ?? "create"}
        role={role}
        busy={busy}
        onCancel={() => setEditing(null)}
        onSave={(details) =>
          update(() => saveRole(serverId, details, role?.roleId))
        }
      />
    );
  }
  return (
    <div className="server-roles">
      <div className="cr-actions">
        <h2>
          {data.serverName}{" "}
          <small>
            {t("역할")} {roles.length}
            {t("개")}
          </small>
        </h2>
        <div className="role-options">
          <button disabled={locked} onClick={refresh}>
            <RotateCw size={16} aria-hidden="true" />
            {t("새로고침")}
          </button>
          {owner && (
            <button
              disabled={locked}
              className="cr-primary"
              onClick={() => setEditing("create")}
            >
              <Plus size={16} aria-hidden="true" />
              {t("역할 만들기")}
            </button>
          )}
        </div>
      </div>
      <p>
        {t(
          "목록 위쪽일수록 높은 역할이에요. 여러 역할을 맡으면 권한이 합쳐져요.",
        )}
      </p>
      <small>
        {t(
          "멤버 관리는 자신보다 낮은 멤버에게만, 채널 관리는 기존 채널에만 적용돼요. 초대하기는 서버 설정에서 정해진 사람만 초대하게 했을 때 필요해요. 용어집 관리는 서버 용어집을 저장하고 지울 수 있어요. 역할 변경은 서버 소유자만 가능해요.",
        )}
      </small>
      {busy ? (
        <p role="status">
          {saving ? t("변경을 확인하고 있어요.") : t("목록을 갱신하고 있어요.")}
        </p>
      ) : change.error ? (
        <p role="alert">
          {t(message(change.error))} {t("최신 목록을 확인해 주세요.")}
        </p>
      ) : change.isSuccess ? (
        <p role="status">{t("변경 후 목록을 갱신했어요.")}</p>
      ) : null}
      {formOpen && !current && editor()}
      {!roles.length && !formOpen && <p>{t("아직 만든 역할이 없어요.")}</p>}
      <ol aria-label={t("역할 순위")}>
        {roles.map((role) => (
          <li key={role.roleId}>
            {formOpen && current === role ? (
              editor(original)
            ) : (
              <>
                <span>
                  <b>
                    <Dot color={role.color} />
                    {role.name}
                  </b>
                  <small>{permissions([role])}</small>
                </span>
                {owner && (
                  <div className="role-options">
                    {[-1, 1].map((step) => (
                      <button
                        key={step}
                        aria-label={
                          role.name +
                          (step < 0 ? " " + t("위로") : " " + t("아래로"))
                        }
                        disabled={
                          locked ||
                          (step < 0
                            ? role.position === 1
                            : role.position === roles.length)
                        }
                        onClick={() =>
                          update(() =>
                            saveRole(
                              serverId,
                              { position: role.position + step },
                              role.roleId,
                            ),
                          )
                        }
                      >
                        {step < 0 ? (
                          <ArrowUp size={16} />
                        ) : (
                          <ArrowDown size={16} />
                        )}
                      </button>
                    ))}
                    <button
                      disabled={locked}
                      aria-label={role.name + " " + t("수정")}
                      onClick={() => setEditing(role)}
                    >
                      {t("수정")}
                    </button>
                    <button
                      disabled={locked}
                      aria-label={role.name + " " + t("삭제")}
                      onClick={() => {
                        if (
                          window.confirm(
                            t(
                              "{0} 역할을 삭제할까요? 모든 멤버에게서 이 역할이 회수돼요.",
                              role.name,
                            ),
                          )
                        )
                          update(() => deleteRole(serverId, role.roleId));
                      }}
                    >
                      {t("삭제")}
                    </button>
                  </div>
                )}
              </>
            )}
          </li>
        ))}
      </ol>
      {roles.length > 0 && (
        <>
          <h2>{t("멤버별 역할")}</h2>
          <ul aria-label={t("멤버별 역할")}>
            {members
              .filter((m) => m.role !== "owner")
              .map((m) => {
                const assigned = roles.filter((r) =>
                  m.roleIds?.includes(r.roleId),
                );
                const name = m.nickname + "#" + m.tag;
                return (
                  <li key={m.userId}>
                    <span>
                      <b>{name}</b>
                      <small>
                        {m.role === "admin" && t("관리자 ·") + " "}
                        {permissions(assigned, m.role === "admin")}
                      </small>
                    </span>
                    <div className="role-options">
                      {roles.map((role) => {
                        const active = assigned.includes(role);
                        const action = active ? t("회수") : t("부여");
                        const badge = (
                          <>
                            <Dot color={role.color} />
                            {role.name}
                          </>
                        );
                        if (!owner)
                          return active ? (
                            <span key={role.roleId}>{badge}</span>
                          ) : null;
                        return (
                          <button
                            key={role.roleId}
                            aria-pressed={active}
                            aria-label={name + " " + role.name + " " + action}
                            disabled={locked}
                            onClick={() => {
                              if (
                                window.confirm(
                                  active
                                    ? t(
                                        "{0} 님에게 {1} 역할을 회수할까요?",
                                        name,
                                        role.name,
                                      )
                                    : t(
                                        "{0} 님에게 {1} 역할을 부여할까요?",
                                        name,
                                        role.name,
                                      ),
                                )
                              )
                                update(() =>
                                  changeRole(
                                    serverId,
                                    m.userId,
                                    !active,
                                    role.roleId,
                                  ),
                                );
                            }}
                          >
                            {badge}
                            {active ? (
                              <Check aria-hidden="true" size={15} />
                            ) : (
                              <Plus size={15} aria-hidden="true" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </li>
                );
              })}
          </ul>
        </>
      )}
    </div>
  );
}
