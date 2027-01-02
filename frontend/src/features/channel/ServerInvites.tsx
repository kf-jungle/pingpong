import { useDisplay } from "../../shared/display/language";
import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, Trash2 } from "lucide-react";
import { useMember } from "../account/account";
import { Choice } from "../room/formFields";
import { useOpenServer } from "./serverApi";
import {
  createInvite,
  deleteInvite,
  inviteError,
  listInvites,
  type InviteExpiry,
  type ServerInvite,
} from "./serverInviteApi";
import "./serverInvites.css";

const expiries = [
  { value: "day", text: "1일" },
  { value: "week", text: "7일" },
  { value: "never", text: "만료 없음" },
] as const satisfies { value: InviteExpiry; text: string }[];

// 화면을 닫으면 링크를 메모리에 남기지 않는다.
const options = { networkMode: "always", retry: false, gcTime: 0 } as const;

/** 주소에 적힌 서버의 초대 링크 화면. */
export function ServerInvites() {
  return (
    <div className="pg-s web-content server-invites">
      <Opened />
    </div>
  );
}

function Opened() {
  const { t } = useDisplay();
  const opened = useOpenServer();
  const member = useMember();
  if (!opened)
    return <p className="web-empty">{t("초대할 서버를 먼저 열어 주세요.")}</p>;
  if (!member)
    return (
      <p className="web-empty">{t("로그인하면 초대 링크를 볼 수 있어요.")}</p>
    );
  return (
    <Invites
      // 서버나 계정이 바뀌면 앞에서 고른 기간과 안내를 지운다.
      key={opened.serverId + member.userId}
      serverId={opened.serverId}
      serverName={opened.name}
      userId={member.userId}
    />
  );
}

function Invites({
  serverId,
  serverName,
  userId,
}: {
  serverId: string;
  serverName: string | undefined;
  userId: string;
}) {
  const { t } = useDisplay();
  const client = useQueryClient();
  const [expiry, setExpiry] = useState<InviteExpiry>("week");
  const queryKey = ["servers", userId, "invites", serverId];
  const invites = useQuery({
    queryKey,
    queryFn: ({ signal }) => listInvites(serverId, signal),
    ...options,
  });
  // 저장된 뒤 응답만 끊겼을 수 있어 결과와 상관없이 목록을 다시 받는다.
  const onSettled = () => client.invalidateQueries({ queryKey });
  const create = useMutation({
    mutationFn: () => createInvite(serverId, expiry),
    ...options,
    onSettled,
  });
  const remove = useMutation({
    mutationFn: (code: string) => deleteInvite(serverId, code),
    ...options,
    onSettled,
  });
  // 다시 받지 못한 목록에는 이미 끝난 링크가 남아 있을 수 있어 보여 주지 않는다.
  if (invites.isError && invites.isFetchedAfterMount)
    return (
      <div className="web-empty">
        <p role="alert">
          {t("초대 링크를 불러오지 못했어요.")} {t(inviteError(invites.error))}
        </p>
        <button
          type="button"
          className="btn"
          disabled={invites.isFetching}
          onClick={() => void invites.refetch()}
        >
          {t("다시 시도")}
        </button>
      </div>
    );
  const { data } = invites;
  if (data === undefined || !invites.isFetchedAfterMount)
    return <p role="status">{t("초대 링크를 불러오는 중이에요.")}</p>;
  if (data === null)
    return (
      <p className="web-empty">
        {t(
          "이 서버에 초대할 권한이 없어요. 서버 소유자나 관리자에게 초대를 부탁해 주세요.",
        )}
      </p>
    );
  const busy = create.isPending || remove.isPending;
  const error = create.error ?? remove.error;
  const isMine = (invite: ServerInvite) => invite.createdBy === userId;
  const mine = data.some(isMine);
  // 새 링크로 바꾸면 만든 순서가 맨 뒤가 되므로, 방금 만든 내 링크를 위로 올린다.
  const ordered = data.toSorted((a, b) => +isMine(b) - +isMine(a));
  return (
    <>
      <section aria-label={t("새 초대 링크")}>
        {serverName && <h2>{serverName}</h2>}
        <p>
          {t("링크를 받은 사람은 로그인하면 바로 서버에 들어올 수 있어요.")}
        </p>
        <div className="server-invite-new">
          <Choice
            label={t("쓸 수 있는 기간")}
            name="expiry"
            options={expiries}
            value={expiry}
            disabled={busy}
            soft
            onChange={setExpiry}
          />
          <button
            type="button"
            className="btn pri"
            disabled={busy}
            onClick={() => {
              remove.reset();
              create.mutate();
            }}
          >
            {create.isPending
              ? t("만드는 중…")
              : mine
                ? t("새 링크로 바꾸기")
                : t("링크 만들기")}
          </button>
        </div>
        {mine && (
          <p className="mut">
            {t("새 링크로 바꾸면 지금 내 링크는 바로 만료돼요.")}
          </p>
        )}
        {error && <p role="alert">{t(inviteError(error))}</p>}
      </section>
      {data.length ? (
        <ul
          aria-label={t("사용 중인 초대 링크")}
          aria-busy={invites.isFetching}
        >
          {ordered.map((invite) => (
            <InviteRow
              key={invite.code}
              invite={invite}
              mine={isMine(invite)}
              busy={busy}
              remove={() => {
                if (
                  !window.confirm(
                    t("이 링크를 지울까요? 지운 링크로는 더 들어올 수 없어요."),
                  )
                )
                  return;
                create.reset();
                remove.mutate(invite.code);
              }}
            />
          ))}
        </ul>
      ) : (
        <p className="mut">{t("아직 사용 중인 링크가 없어요.")}</p>
      )}
    </>
  );
}

function InviteRow({
  invite,
  mine,
  busy,
  remove,
}: {
  invite: ServerInvite;
  mine: boolean;
  busy: boolean;
  remove: () => void;
}) {
  const { t, locale } = useDisplay();
  const dateTime = new Intl.DateTimeFormat(locale, {
    month: "long",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
  const input = useRef<HTMLInputElement>(null);
  const [notice, setNotice] = useState("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(invite.url);
      setNotice("링크를 복사했어요.");
    } catch {
      input.current?.focus();
      input.current?.select();
      setNotice("선택한 링크를 직접 복사해 주세요.");
    }
  }
  return (
    <li>
      <p>
        <b>{mine ? t("내 링크") : t("다른 사람이 만든 링크")}</b>
        <small>
          {invite.expiresAt
            ? t("{0}까지", dateTime.format(new Date(invite.expiresAt)))
            : t("만료 없음")}
        </small>
      </p>
      <div>
        <input
          ref={input}
          className="rev-input"
          aria-label={
            mine ? t("내 초대 링크") : t("다른 사람이 만든 초대 링크")
          }
          readOnly
          disabled={busy}
          value={invite.url}
          onFocus={(event) => event.currentTarget.select()}
        />
        <button
          type="button"
          className="btn"
          // 바꾸거나 지우는 동안에는 이미 끝난 링크일 수 있다.
          disabled={busy}
          onClick={() => void copy()}
        >
          <Copy size={16} aria-hidden="true" />
          {t("복사")}
        </button>
        {invite.canDelete && (
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={remove}
          >
            <Trash2 size={16} aria-hidden="true" />
            {t("지우기")}
          </button>
        )}
      </div>
      <small role="status">{t(notice)}</small>
    </li>
  );
}
