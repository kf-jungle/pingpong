import { useDisplay } from "../../shared/display/language";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router";
import { Flag } from "lucide-react";
import {
  currentMember,
  noteLoginRequired,
  useMember,
} from "../account/account";
import {
  clearReturnPath,
  readReturnPath,
  friendDraft,
  rememberFriendRequest,
} from "../account/returnPath";
import { dmError, dmPath, openDm } from "../dm/dmApi";
import { ReportDialog } from "../moderation/ReportDialog";
import { trackPresence } from "../presence/presence";
import { PresenceLabel } from "../presence/PresenceLabel";
import { RoomAvatar } from "../room/RoomAvatar";
import { RoomDialog } from "../room/RoomDialog";
import { entryOutcomeUnknown } from "../room/roomApi";
import { useSession } from "../room/session";
import { BlockDialog } from "./BlockDialog";
import {
  answerRequest,
  friendError,
  listFriends,
  listRequests,
  removeFriend,
  sendRequest,
  type Friend,
} from "./friendApi";
import "./friends.css";

function Profile({
  person,
  detail,
  children,
}: {
  person: Friend;
  detail: ReactNode;
  children?: ReactNode;
}) {
  return (
    <li className="friend-row">
      <RoomAvatar nickname={person.nickname} />
      <div>
        <strong>{person.nickname}</strong>{" "}
        <span className="mut">#{person.tag}</span>
        <small>{detail}</small>
      </div>
      {children}
    </li>
  );
}

function AddFriend({
  pending = false,
  send,
}: {
  pending?: boolean;
  send?: (name: string, tag: string) => void;
}) {
  const { t } = useDisplay();
  const navigate = useNavigate();
  const inRoom = useSession((s) => !!s.current);
  const [draft] = useState(() => {
    const saved = send ? readReturnPath() : null;
    return saved && "draft" in saved
      ? friendDraft.safeParse(saved.draft).data
      : null;
  });
  useEffect(() => {
    if (draft) clearReturnPath();
  }, [draft]);
  const [nickname, setNickname] = useState(draft?.nickname ?? "");
  const [tag, setTag] = useState(draft?.tag ?? "");
  const [saveFailed, setSaveFailed] = useState(false);
  const valid = friendDraft.safeParse({ nickname, tag }).success;
  return (
    <form
      className="friend-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (pending || !valid) return;
        if (send) send(nickname.trim(), tag);
        else if (rememberFriendRequest(nickname.trim(), tag))
          void navigate(inRoom ? "/rooms/current" : "/screens/login");
        else setSaveFailed(true);
      }}
    >
      {!send && (
        <p>
          {t(
            "친구 요청은 회원만 보낼 수 있어요. 상대 닉네임과 식별번호는 이 탭에 임시 저장돼요. 30분 안에 로그인하면 복원되고, 방에 새로 입장하면 삭제돼요.",
          )}{" "}
          {inRoom
            ? t("상대를 저장한 뒤 방에서 나가 로그인해 주세요.")
            : t("로그인하거나 가입한 후 상대를 확인하고 요청을 보내세요.")}
        </p>
      )}
      {draft && (
        <p>{t("로그인 전에 입력한 상대를 확인한 뒤 요청을 보내세요.")}</p>
      )}
      <div className="friend-fields">
        <label className="fld">
          {t("닉네임")}
          <input
            className="rev-input"
            required
            placeholder={t("20자 이내")}
            autoComplete="off"
            disabled={pending}
            value={nickname}
            onChange={(e) => setNickname(e.target.value)}
          />
        </label>
        <label className="fld">
          {t("식별번호")}
          <input
            className="rev-input"
            required
            placeholder={t("숫자 4자리")}
            inputMode="numeric"
            autoComplete="off"
            pattern="[0-9]{4}"
            maxLength={4}
            disabled={pending}
            value={tag}
            onChange={(e) => setTag(e.target.value)}
          />
        </label>
        <button className="btn pri" type="submit" disabled={pending || !valid}>
          {send
            ? t("친구 요청 보내기")
            : inRoom
              ? t("저장하고 방으로 돌아가기")
              : t("로그인·가입 후 계속")}
        </button>
      </div>
      {nickname && !friendDraft.shape.nickname.safeParse(nickname).success && (
        <p role="alert">
          {t(
            "닉네임은 앞뒤 공백을 제외하고 1~20자로 입력해 주세요. 잘못된 문자는 사용할 수 없어요.",
          )}
        </p>
      )}
      {saveFailed && (
        <p role="alert">
          {t("이 브라우저에서 입력을 저장할 수 없어요.")}{" "}
          <Link to={inRoom ? "/rooms/current" : "/screens/login"}>
            {t("로그인 후 다시 입력하기")}
          </Link>
        </p>
      )}
    </form>
  );
}

export function FriendPanel({ requests }: { requests: boolean }) {
  const { t } = useDisplay();
  const member = useMember();
  const current = useSession((s) => s.current);
  return (
    <div className="pg-s web-content friend-panel">
      <nav className="fb" aria-label={t("관련 화면")}>
        <Link
          className="btn"
          to={requests ? "/screens/friends" : "/screens/friend-requests"}
        >
          {requests ? t("친구 목록") : t("친구 요청")}
        </Link>
        {!requests && (
          <>
            <Link className="btn" to="/screens/dm-group">
              {t("그룹 대화 만들기")}
            </Link>
            <Link className="btn" to="/screens/blocked">
              {t("차단 목록")}
            </Link>
          </>
        )}
        {!current && !member && (
          <Link className="btn" to="/screens/login">
            {t("로그인")}
          </Link>
        )}
        {current && !member && (
          <Link className="btn" to="/rooms/current">
            {t("방으로 돌아가기")}
          </Link>
        )}
      </nav>
      {member ? (
        <>
          <p>
            {t("내 프로필")}{" "}
            <strong>
              {member.nickname} #{member.tag}
            </strong>
          </p>
          <MemberPanel
            key={member.userId + ":" + requests}
            userId={member.userId}
            requests={requests}
          />
        </>
      ) : (
        <AddFriend />
      )}
    </div>
  );
}

function MemberPanel({
  userId,
  requests,
}: {
  userId: string;
  requests: boolean;
}) {
  const { t } = useDisplay();
  const [search, setSearch] = useState("");
  const [report, setReport] = useState<Friend | null>(null);
  const [remove, setRemove] = useState<Friend | null>(null);
  const [block, setBlock] = useState<Friend | null>(null);
  const client = useQueryClient();
  const navigate = useNavigate();
  function loginError(error: unknown): never {
    if (currentMember()?.userId === userId) noteLoginRequired(error);
    throw error;
  }
  const query = useQuery({
    queryKey: ["friends", userId, requests],
    queryFn: async ({ signal }) => {
      if (requests) return listRequests(signal).catch(loginError);
      const latest = trackPresence();
      const found = await listFriends(signal).catch(loginError);
      return { ...found, items: latest(found.items) };
    },
    gcTime: 0,
    retry: false,
    networkMode: "always",
  });
  const action = useMutation({
    mutationFn: (change: () => Promise<string>) => change().catch(loginError),
    retry: false,
    networkMode: "always",
    onSettled: () => {
      if (currentMember()?.userId === userId)
        return client.invalidateQueries({ queryKey: ["friends", userId] });
    },
  });
  const open = useMutation({
    mutationFn: (person: Friend) => openDm([person.userId]),
    retry: false,
    networkMode: "always",
  });
  const busy = action.isPending || query.isPending || open.isPending;
  const data = query.data;
  const filter = search.trim().toLowerCase();
  const friends =
    data && "items" in data
      ? data.items.filter((person) =>
          (person.nickname + "#" + person.tag).toLowerCase().includes(filter),
        )
      : [];

  return (
    <>
      {requests && (
        <AddFriend
          pending={busy}
          send={(nickname, tag) =>
            action.mutate(() => sendRequest(nickname, tag))
          }
        />
      )}
      <div className="fb">
        {!requests && (
          <input
            type="search"
            className="rev-input"
            aria-label={t("친구 검색")}
            placeholder={t("닉네임 또는 식별번호 검색")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        )}
        <button
          className="btn"
          disabled={query.isFetching || busy}
          onClick={() => {
            action.reset();
            open.reset();
            void query.refetch();
          }}
        >
          {t("새로고침")}
        </button>
      </div>
      {action.isError && <p role="alert">{t(friendError(action.error))}</p>}
      {action.isSuccess && <p role="status">{t(action.data)}</p>}
      {open.isError && (
        <p role="alert">
          {t(dmError(open.error))}{" "}
          {entryOutcomeUnknown(open.error) && t("메시지를 다시 눌러 주세요.")}
        </p>
      )}
      {query.isPending && <p role="status">{t("목록을 불러오고 있어요.")}</p>}
      {query.isError && <p role="alert">{t(friendError(query.error))}</p>}
      {data && "received" in data && (
        <>
          <section>
            <h2>
              {t("받은 요청 ·")} {data.received.length}
            </h2>
            {!data.received.length && (
              <p className="mut">{t("받은 친구 요청이 없어요.")}</p>
            )}
            <ul>
              {data.received.map((item) => (
                <Profile
                  key={item.requestId}
                  person={item.fromUser}
                  detail={t("응답 대기 중")}
                >
                  <button
                    className="btn pri"
                    disabled={busy}
                    onClick={() =>
                      action.mutate(() => answerRequest(item.requestId, true))
                    }
                  >
                    {t("수락")}
                  </button>
                  <button
                    className="btn"
                    disabled={busy}
                    onClick={() =>
                      action.mutate(() => answerRequest(item.requestId, false))
                    }
                  >
                    {t("거절")}
                  </button>
                  <button
                    className="btn"
                    disabled={busy}
                    onClick={() => setBlock(item.fromUser)}
                  >
                    {t("차단")}
                  </button>
                </Profile>
              ))}
            </ul>
          </section>
          <section>
            <h2>
              {t("보낸 요청 ·")} {data.sent.length}
            </h2>
            {!data.sent.length && (
              <p className="mut">{t("보낸 친구 요청이 없어요.")}</p>
            )}
            <ul>
              {data.sent.map((item) => (
                <Profile
                  key={item.requestId}
                  person={item.toUser}
                  detail={t("수락 대기 중")}
                />
              ))}
            </ul>
          </section>
        </>
      )}
      {data && "items" in data && (
        <section>
          <h2>
            {t("친구 목록 ·")} {friends.length}
          </h2>
          {!friends.length && (
            <p className="web-empty">
              {filter
                ? t("검색 결과가 없어요.")
                : t("아직 추가한 친구가 없어요.")}
            </p>
          )}
          <ul>
            {friends.map((person) => (
              <Profile
                key={person.userId}
                person={person}
                detail={<PresenceLabel status={person.status} />}
              >
                <button
                  className="btn pri"
                  disabled={busy}
                  onClick={() => {
                    action.reset();
                    // 기다리는 사이 다른 화면으로 갔으면 대화로 데려가지 않는다.
                    open.mutate(person, {
                      onSuccess: (dm) => void navigate(dmPath(dm.channelId)),
                    });
                  }}
                >
                  {open.isPending && open.variables.userId === person.userId
                    ? t("여는 중…")
                    : t("메시지")}
                </button>
                <button
                  className="btn"
                  disabled={busy}
                  onClick={() => setRemove(person)}
                >
                  {t("친구 삭제")}
                </button>
                <button
                  className="btn"
                  disabled={busy}
                  onClick={() => setBlock(person)}
                >
                  {t("차단")}
                </button>
                {person.userId !== userId && (
                  <button
                    type="button"
                    className="btn"
                    aria-label={
                      person.nickname + "#" + person.tag + " " + t("계정 신고")
                    }
                    aria-haspopup="dialog"
                    title={t("계정 신고")}
                    onClick={() => setReport(person)}
                  >
                    <Flag size={16} aria-hidden="true" />
                  </button>
                )}
              </Profile>
            ))}
          </ul>
        </section>
      )}
      {block && <BlockDialog person={block} close={() => setBlock(null)} />}
      {report && (
        <ReportDialog
          target={{
            kind: "USER",
            id: report.userId,
            label: report.nickname + "#" + report.tag,
          }}
          close={() => setReport(null)}
        />
      )}
      {remove && (
        <RoomDialog title={t("친구 삭제")} close={() => setRemove(null)}>
          <p>
            {remove.nickname} #{remove.tag}
            {t("님을 삭제하면 서로의 친구 목록에서 사라져요.")}
          </p>
          <footer className="cr-actions">
            <button onClick={() => setRemove(null)}>{t("취소")}</button>
            <button
              className="cr-destructive"
              onClick={() => {
                setRemove(null);
                action.mutate(() => removeFriend(remove.userId));
              }}
            >
              {t("삭제")}
            </button>
          </footer>
        </RoomDialog>
      )}
    </>
  );
}
