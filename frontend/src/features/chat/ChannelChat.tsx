import { PermissionHost } from "../settings/permissionHost";
import { ReactionBar, PinBar, PinNotice } from "./MessageActivity";
import { useActivity } from "./useActivity";
import { problem } from "./activityApi";
import { useDisplay } from "../../shared/display/language";
import {
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  skipToken,
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  AtSign,
  ArrowDown,
  LockKeyhole,
  RotateCw,
  CircleAlert,
} from "lucide-react";
import { ApiError } from "../../shared/api/client";
import { ReportDialog, type ReportTarget } from "../moderation/ReportDialog";
import { listMembers } from "../moderation/memberApi";
import { useMember } from "../account/account";
import { usePreferences } from "../settings/usePreferences";
import type { Target } from "../settings/notifications";
import type { Navigation } from "../workspace/serverRooms";
import {
  historyPage,
  onChange,
  mergeMessages,
  sendMessage,
  subscribeMessages,
  type ChatMessage,
} from "./messageApi";
import { MediaImage, LinkCard } from "./MediaPicker";
import { RoomInviteCard } from "./RoomInviteCard";
import { ChatComposer } from "./ChatComposer";
import { emptyDraft, type Draft } from "./mentionDraft";
import { ChannelNotifications } from "../settings/NotificationCenter";
import "./channelChat.css";
import { MessageActions } from "./MessageActions";

export function ChatTools({
  selected,
  mentionsOnly,
  toggle,
}: {
  selected: Target;
  mentionsOnly: boolean;
  toggle: () => void;
}) {
  const { t } = useDisplay();
  return (
    <div className="chat-toolbar">
      <button
        type="button"
        className="chat-mentions"
        aria-pressed={mentionsOnly}
        aria-label={t("내 멘션")}
        title={t(
          mentionsOnly ? "모든 메시지 보기" : "불러온 대화에서 내 멘션만 보기",
        )}
        onClick={toggle}
      >
        <AtSign size={17} aria-hidden="true" /> <span>{t("내 멘션")}</span>
      </button>
      <ChannelNotifications target={selected} />
    </div>
  );
}
export function ChannelChat({
  nav,
  mentionsOnly,
  showAll,
  closed,
}: {
  nav: Navigation;
  mentionsOnly: boolean;
  showAll: () => void;
  /** 내가 차단한 상대처럼 이유를 아는 DM은 입력창 대신 이 안내를 보인다. */
  closed?: ReactNode;
}) {
  const { t } = useDisplay();
  const member = useMember();
  const { query, channel: selected, channelId: id } = nav;
  const p = query.data;
  if (!member)
    return <p className="pg-s">{t("로그인하면 채널 대화를 볼 수 있어요.")}</p>;
  if (nav.direct && id)
    return (
      <section className="channel-chat" aria-label={t("개인 대화")}>
        <Timeline
          key={JSON.stringify([member.userId, id])}
          user={member.userId}
          self={member.nickname}
          channel={id}
          mentionsOnly={false}
          showAll={showAll}
          closed={closed}
        />
      </section>
    );
  if (!p)
    return (
      <div className="pg-s">
        {query.isError ? (
          <button className="btn" onClick={() => void query.refetch()}>
            {t("채널 다시 불러오기")}
          </button>
        ) : (
          t("채널을 불러오는 중이에요.")
        )}
      </div>
    );
  if (!id || !selected)
    return (
      <div className="pg-s web-empty" role="status">
        {id
          ? t("이 채널을 볼 수 없어요.")
          : t("참여 중인 텍스트 채널이 없어요.")}
        <button className="btn" onClick={() => void query.refetch()}>
          {t("채널 다시 불러오기")}
        </button>
      </div>
    );
  return (
    <section className="channel-chat" aria-label={t("채널 대화")}>
      <Timeline
        key={JSON.stringify([p.userId, id])}
        mentionsOnly={mentionsOnly}
        showAll={showAll}
        self={member.nickname}
        user={p.userId}
        server={selected.serverId}
        channel={id}
        writable={selected.canWrite === true}
      />
    </section>
  );
}

type Props = {
  user: string;
  channel: string;
  server?: string;
  writable?: boolean;
  self: string;
  mentionsOnly: boolean;
  showAll: () => void;
  closed?: ReactNode;
};
const formats = new Map<string, ReturnType<typeof createFormats>>();
function createFormats(locale: string) {
  const time = new Intl.DateTimeFormat(locale, {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
  const todayTime = new Intl.DateTimeFormat(locale, {
    hour: "numeric",
    minute: "2-digit",
  });
  return { time, todayTime };
}
function messageFormats(locale: string) {
  const cached = formats.get(locale);
  if (cached) return cached;
  const value = createFormats(locale);
  formats.set(locale, value);
  return value;
}
export function MessageTime({ value }: { value: string }) {
  const { locale } = useDisplay();
  const { time, todayTime } = messageFormats(locale);
  const date = new Date(value);
  const today = date.toDateString() === new Date().toDateString();
  return (
    <time dateTime={value} title={time.format(date)}>
      {(today ? todayTime : time).format(date)}
    </time>
  );
}
type Outgoing = {
  id: string;
  text: string;
  draft: Draft;
  after: string;
  createdAt: string;
  error?: string;
};

function Timeline({
  channel,
  server,
  user,
  writable: channelWritable,
  self,
  mentionsOnly,
  showAll,
  closed,
}: Props) {
  const permissionHost = useContext(PermissionHost);
  const { t } = useDisplay();
  const history = useInfiniteQuery({
    queryKey: [server ? "messages" : "direct-messages", user, channel],
    gcTime: 0,
    refetchOnWindowFocus: !server,
    refetchOnReconnect: !server,
    retry: false,
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) =>
      historyPage(channel, pageParam ? { before: pageParam } : {}, signal),
    getNextPageParam: (page) => page.before,
  });
  const roster = useQuery<Awaited<ReturnType<typeof listMembers>>>({
    queryKey: ["chat-members", user, server],
    // 읽기 전용 공지에서는 관리자가 일찍 해제해도 can_write가 바뀌지 않는다.
    refetchInterval: ({ state }) =>
      server && state.data?.members.find((m) => m.userId === user)?.timeoutUntil
        ? 30_000
        : false,
    queryFn: server ? ({ signal }) => listMembers(server, signal) : skipToken,
    gcTime: 0,
    retry: false,
  });
  const members = roster.data?.members;
  const {
    query: { refetch: refreshAccess },
  } = usePreferences({ enabled: !!server, watchChat: !!server });
  const timeoutUntil = members?.find((m) => m.userId === user)?.timeoutUntil;
  const refreshRoster = roster.refetch;
  const previousWrite = useRef(channelWritable);
  useEffect(() => {
    // 타임아웃이 새로 걸리면 최신 종료 시각을 명단에서 읽는다.
    if (server && previousWrite.current && !channelWritable)
      void refreshRoster({ cancelRefetch: false });
    previousWrite.current = channelWritable;
  }, [server, channelWritable, refreshRoster]);
  useEffect(() => {
    if (!server || !timeoutUntil) return;
    const delay = Date.parse(timeoutUntil) - Date.now();
    if (delay <= 0) return;
    // 화면의 시계로 권한을 부여하지 않고 만료 시점에 서버 판정을 다시 받는다.
    const timer = window.setTimeout(
      () => {
        void refreshAccess();
        void refreshRoster();
      },
      Math.min(delay + 250, 604801000),
    );
    return () => window.clearTimeout(timer);
  }, [server, timeoutUntil, refreshAccess, refreshRoster]);
  useEffect(() => {
    if (
      server &&
      history.error instanceof ApiError &&
      history.error.status === 403
    )
      void refreshAccess();
  }, [server, history.error, refreshAccess]);
  const names = useMemo(
    () => new Map(members?.map((m) => [m.userId, m.nickname])),
    [members],
  );
  const [report, setReport] = useState<ReportTarget | null>(null);
  const [live, setLive] = useState<ChatMessage[]>([]);
  const [reloadFailed, setReloadFailed] = useState(false);
  // 조회 중 발생한 변경만 새 이력 위에 적용한다. 실패하면 기존 화면을 그대로 남긴다.
  const reloading = useRef<{ items: ChatMessage[] } | null>(null);
  const { refetch } = history;
  const client = useQueryClient();
  const appendLive = useCallback((items: ChatMessage[]) => {
    if (reloading.current)
      reloading.current.items = mergeMessages(reloading.current.items, items);
    setLive((old) => mergeMessages(old, items));
  }, []);
  const reloadHistory = useCallback(async () => {
    const request = { items: [] as ChatMessage[] };
    reloading.current = request;
    setReloadFailed(false);
    // 초기 조회나 더 오래된 페이지 조회도 재접속 전 요청이면 취소한다.
    await client.cancelQueries({
      queryKey: [server ? "messages" : "direct-messages", user, channel],
      exact: true,
    });
    if (reloading.current !== request) return;
    const result = await refetch();
    // 채널을 바꾸거나 다시 연결되면 앞선 조회 결과는 화면에 반영하지 않는다.
    if (reloading.current !== request) return;
    reloading.current = null;
    if (result.isSuccess) setLive(request.items);
    else setReloadFailed(true);
  }, [client, refetch, server, user, channel]);
  useEffect(
    () => () => {
      reloading.current = null;
    },
    [],
  );
  const [draft, change] = useState(emptyDraft);
  const [outgoing, setOutgoing] = useState<Outgoing[]>([]);
  const sending = useRef(new Set<string>());
  const [below, setBelow] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);
  const anchor = useRef<{ height: number; top: number } | null>(null);
  const previousPages = useRef(0);
  useEffect(
    () =>
      subscribeMessages((owner, id, items) => {
        if (owner === user && id === channel) appendLive(items);
      }),
    [user, channel, appendLive],
  );
  const [deleted, setDeleted] = useState(() => new Set<string>());
  useEffect(
    () =>
      onChange((owner, event) => {
        if (owner !== user) return;
        if (!event) {
          void reloadHistory();
          return;
        }
        if (event.channelId !== channel) return;
        const updated = event.updated;
        if (updated) {
          appendLive([updated]);
        } else {
          setDeleted((old) => new Set(old).add(event.id));
          if (reloading.current)
            reloading.current.items = reloading.current.items.filter(
              (m) => m.id !== event.id,
            );
          setLive((old) => old.filter((m) => m.id !== event.id));
        }
      }),
    [channel, user, appendLive, reloadHistory],
  );
  const messages = useMemo(
    () =>
      mergeMessages(
        history.data?.pages.flatMap((p) => p.items) ?? [],
        live,
      ).filter(
        (m) =>
          !deleted.has(m.id) && (!m.notice || !deleted.has(m.notice.targetId)),
      ),
    [history.data, live, deleted],
  );
  const activity = useActivity(
    user,
    channel,
    messages,
    appendLive,
    timeoutUntil,
  );
  const pins = activity.pins;
  useEffect(() => {
    // 읽기 전용 채널에서는 타임아웃이 시작돼도 작성 권한이 바뀌지 않는다.
    if (server && pins?.canReact === false && !timeoutUntil)
      void refreshRoster({ cancelRefetch: false });
  }, [server, pins?.canReact, timeoutUntil, refreshRoster]);
  const [target, setTarget] = useState("");
  const navigation = useRef<AbortController | null>(null);
  useEffect(() => () => navigation.current?.abort(), []);
  async function jump(id: string, seq: string) {
    navigation.current?.abort();
    const c = new AbortController();
    navigation.current = c;
    if (mentionsOnly) showAll();
    if (!messages.some((m) => m.id === id)) {
      try {
        const page = await historyPage(
          channel,
          {
            after: String(BigInt(seq) > 11n ? BigInt(seq) - 11n : 0n),
            limit: "21",
          },
          c.signal,
        );
        if (c.signal.aborted) return;
        if (!page.items.some((m) => m.id === id)) {
          activity.setError("메시지를 찾을 수 없어요.");
          return;
        }
        appendLive(page.items);
      } catch (e) {
        if (!c.signal.aborted) activity.setError(problem(e));
        return;
      }
    }
    pinned.current = false;
    setTarget(id);
    setBelow(true);
  }
  useLayoutEffect(() => {
    if (!target) return;
    const row = Array.from(
      list.current?.querySelectorAll<HTMLElement>("[data-message]") ?? [],
    ).find((el) => el.dataset.message === target);
    row?.scrollIntoView?.({ block: "center" });
    const timer = setTimeout(() => setTarget(""), 2000);
    return () => clearTimeout(timer);
  }, [target]);
  // 서버는 차단 해제를 알리지 않는다. 쓸 수 없다고 읽은 뒤에 글이 왔으면 풀렸을 수 있어 쓰기 권한만 다시 읽는다.
  // 대화 전체를 다시 읽으면 불러온 지난 글이 밀려 읽던 자리가 바뀐다.
  const recheck = useQuery({
    queryKey: ["direct-can-write", user, channel],
    queryFn: ({ signal }) => historyPage(channel, { limit: "1" }, signal),
    enabled: false,
    gcTime: 0,
    retry: 1,
  });
  const first = history.data?.pages[0];
  // 순번이 더 큰 응답이 나중에 읽은 것이다.
  const access =
    first &&
    recheck.data &&
    BigInt(recheck.data.through) > BigInt(first.through)
      ? recheck.data
      : first;
  const writable = server
    ? channelWritable
    : !closed && access?.directCanWrite === true;
  const newest = messages.at(-1)?.seq ?? "0";
  const outdated =
    !server &&
    access?.directCanWrite === false &&
    BigInt(newest) > BigInt(access.through);
  const { isFetching: checking, refetch: check } = recheck;
  const checked = useRef("");
  useEffect(() => {
    // 글이 몰려도 한 번에 하나만 읽는다. 끝내 실패하면 다음 글에서 다시 읽는다.
    if (!outdated || checking || checked.current === newest) return;
    checked.current = newest;
    void check();
  }, [outdated, checking, newest, check]);
  const deletableAuthors = useMemo(
    () =>
      new Set(members?.filter((m) => m.canDeleteMessages).map((m) => m.userId)),
    [members],
  );
  const owner = members?.some((m) => m.userId === user && m.role === "owner");
  // 전송한 뒤 새 글이 와도 실패한 글은 처음 보낸 위치에 남긴다.
  const rows = useMemo(() => {
    if (mentionsOnly)
      return messages.filter(
        (m) => !m.roomInvite && !m.joined && m.text.includes("<@" + user + ">"),
      );
    const result: (ChatMessage | Outgoing)[] = [];
    let i = 0;
    for (const m of messages) {
      while (i < outgoing.length && BigInt(outgoing[i].after) < BigInt(m.seq))
        result.push(outgoing[i++]);
      result.push(m);
    }
    return result.concat(outgoing.slice(i));
  }, [messages, outgoing, mentionsOnly, user]);
  function discard(id: string) {
    setOutgoing((items) => items.filter((item) => item.id !== id));
  }
  async function deliver(item: Outgoing) {
    if (!writable || sending.current.has(item.id)) return;
    sending.current.add(item.id);
    setOutgoing((items) =>
      items.map((old) =>
        old.id === item.id ? { ...old, error: undefined } : old,
      ),
    );
    try {
      const m = await sendMessage(
        channel,
        item.id,
        item.text,
        item.draft.media?.id,
      );
      appendLive([m]);
      discard(item.id);
    } catch (error) {
      const denied = error instanceof ApiError && error.status === 403;
      // 상대가 차단했거나 내가 나간 대화다. 다시 읽어 입력창이나 대화를 닫는다.
      if (denied && !server) void history.refetch();
      // 타임아웃이나 차단으로 막혔을 수 있다. 쓰기 권한을 다시 읽는다.
      if (denied && server) void refreshAccess();
      const reason = denied
        ? server
          ? "이 채널에 쓸 권한이 없어요."
          : "이 대화에 메시지를 보낼 수 없어요."
        : error instanceof ApiError && error.status === 422
          ? "내용을 확인하고 다시 보내 주세요."
          : "전송에 실패했어요.";
      setOutgoing((items) =>
        items.map((old) =>
          old.id === item.id ? { ...old, error: reason } : old,
        ),
      );
    } finally {
      sending.current.delete(item.id);
    }
  }
  function send(text: string) {
    const item = {
      id: crypto.randomUUID(),
      text,
      draft,
      after: messages.at(-1)?.seq ?? "0",
      createdAt: new Date().toISOString(),
    };
    pinned.current = true;
    showAll();
    change(emptyDraft);
    setOutgoing((items) => [...items, item]);
    void deliver(item);
  }
  useLayoutEffect(() => {
    pinned.current = true;
    anchor.current = null;
  }, [mentionsOnly]);
  useLayoutEffect(() => {
    const el = list.current;
    if (!el) return;
    const pages = history.data?.pages.length ?? 0;
    if (anchor.current && pages > previousPages.current) {
      el.scrollTop =
        anchor.current.top + el.scrollHeight - anchor.current.height;
      anchor.current = null;
    } else if (pinned.current || !previousPages.current)
      el.scrollTop = el.scrollHeight;
    previousPages.current = pages;
  }, [rows, history.data]);
  function older() {
    const el = list.current;
    if (!el || !history.hasNextPage || history.isFetching) return;
    anchor.current = { height: el.scrollHeight, top: el.scrollTop };
    pinned.current = false;
    void history.fetchNextPage();
  }
  if (history.error instanceof ApiError && history.error.status === 403)
    return (
      <p role="alert">
        {server
          ? t("더 이상 이 채널을 읽을 수 없어요.")
          : t("이 대화를 볼 수 없어요.")}
      </p>
    );
  if (!history.data && history.isError)
    return (
      <div role="alert">
        {t("대화를 불러오지 못했어요.")}{" "}
        <button className="btn" onClick={() => void reloadHistory()}>
          {t("다시 시도")}
        </button>
      </div>
    );
  return (
    <>
      <div className="chat-permission" ref={permissionHost} />
      {reloadFailed && (
        <div role="alert">
          {t(
            "최신 대화를 불러오지 못했어요. 마지막으로 확인한 대화를 표시합니다.",
          )}{" "}
          <button className="btn" onClick={() => void reloadHistory()}>
            {t("다시 시도")}
          </button>
        </div>
      )}
      {pins && pins.items.length > 0 && (
        <PinBar
          key={pins.items[0].id}
          pins={pins}
          jump={jump}
          unpin={(m) => void activity.pin(m, false)}
        />
      )}
      {activity.error && (
        <div className="activity-error" role="alert">
          {t(activity.error)}
          <button onClick={() => activity.setError("")}>{t("닫기")}</button>
        </div>
      )}
      {below && (
        <button
          className="chat-latest"
          onClick={() => {
            navigation.current?.abort();
            setTarget("");
            setBelow(false);
            pinned.current = true;
            if (list.current)
              list.current.scrollTop = list.current.scrollHeight;
          }}
        >
          <ArrowDown size={14} /> {t("최신 글")}
        </button>
      )}
      <div
        ref={list}
        className="chat-timeline"
        role="log"
        aria-label={t("메시지 목록")}
        aria-live="polite"
        onScroll={(e) => {
          const el = e.currentTarget;
          pinned.current =
            el.scrollHeight - el.scrollTop - el.clientHeight < 48;
          setBelow(!pinned.current);
          if (el.scrollTop < 24 && !history.isFetchNextPageError) older();
        }}
      >
        {history.hasNextPage && (
          <button
            className="chat-older"
            onClick={older}
            disabled={history.isFetching}
          >
            {history.isFetchNextPageError
              ? t("이전 메시지 다시 불러오기")
              : history.isFetchingNextPage
                ? t("불러오는 중…")
                : t("이전 메시지 보기")}
          </button>
        )}
        {!rows.length && (
          <p className="chat-empty">
            {history.isPending
              ? t("대화를 불러오는 중이에요.")
              : mentionsOnly
                ? t("불러온 대화에 내 멘션이 없어요.")
                : writable
                  ? t("첫 메시지를 남겨 보세요.")
                  : t("아직 메시지가 없어요.")}
          </p>
        )}
        {rows.map((m) => {
          const local = "draft" in m ? m : null;
          const media = "draft" in m ? m.draft.media : m.media;
          const nickname = "nickname" in m ? m.nickname : self;
          const mine = !("authorId" in m) || m.authorId === user;
          // 소켓에는 요청 ID가 없다. 같은 글이 보이면 본문만 접고 요청을 임의로 성공 처리하지 않는다.
          const possibleEcho =
            local &&
            messages.some(
              (other) =>
                other.authorId === user &&
                other.text === local.text &&
                other.media?.id === local.draft.media?.id &&
                BigInt(other.seq) > BigInt(local.after),
            );
          if (possibleEcho && !local.error) return null;
          const fixed = pins
            ? pins.items.some((p) => p.id === m.id)
            : "pinned" in m && m.pinned;
          const pinAllowed = !!pins && (fixed ? pins.canUnpin : pins.canPin);
          const actions = "authorId" in m && pins && (
            <ReactionBar
              m={m}
              user={user}
              canReact={pins.canReact}
              canRemove={pins.canReact || !server}
              toggle={(emoji) => void activity.react(m, emoji)}
            />
          );
          if ("joined" in m && m.joined)
            return (
              <article key={m.id} className="chat-joined">
                <p>
                  <strong>{m.nickname}</strong>
                  {t("님이 들어왔어요")}
                  <MessageTime value={m.createdAt} />
                </p>
                {m.text && <Body text={m.text} names={names} user={user} />}
                {actions}
              </article>
            );
          if ("authorId" in m && m.notice)
            return (
              <div key={m.id} className="system-chat" data-message={m.id}>
                <PinNotice m={m} jump={jump} />
                {actions}
              </div>
            );
          return (
            <article
              key={m.id}
              className={mine ? "chat-mine" : ""}
              data-message={m.id}
              data-highlight={target === m.id || undefined}
              data-local={local ? true : undefined}
            >
              <div aria-hidden="true" className="chat-avatar">
                {Array.from(nickname)[0]}
              </div>
              <div>
                <strong>{nickname}</strong>
                {mine && <small>{t("나")}</small>}
                <MessageTime value={m.createdAt} />
                {"roomInvite" in m && m.roomInvite ? (
                  <RoomInviteCard
                    invite={m.roomInvite}
                    mine={mine}
                    owner={user}
                  />
                ) : possibleEcho ? (
                  <details>
                    <summary>
                      {t("같은 내용의 글이 있어요. 전송한 내용 보기")}
                    </summary>
                    <Body text={m.text} names={names} user={user} />
                  </details>
                ) : (
                  <Body text={m.text} names={names} user={user} />
                )}
                {media && <MediaImage key={media.id} file={media} controls />}
                {"authorId" in m && m.linkPreview && (
                  <LinkCard card={m.linkPreview} />
                )}
                {"authorId" in m && m.editedAt && <small>{t("수정됨")}</small>}
                {actions}
                {"authorId" in m && (!mine || !m.roomInvite || pinAllowed) && (
                  <MessageActions
                    names={names}
                    user={user}
                    message={{ ...m, pinned: fixed }}
                    onPin={
                      pinAllowed
                        ? () => void activity.pin(m, !fixed)
                        : undefined
                    }
                    canEdit={mine && !!writable && !m.roomInvite}
                    canDelete={
                      !m.roomInvite &&
                      (mine || !!owner || deletableAuthors.has(m.authorId))
                    }
                    onReport={
                      mine
                        ? undefined
                        : () =>
                            setReport({
                              kind: "MESSAGE",
                              id: m.id,
                              label: nickname,
                              authorId: m.authorId,
                              channelId: channel,
                              direct: !server,
                              preview: m.text,
                              inviteRoomName: m.roomInvite?.roomName,
                            })
                    }
                  />
                )}
                {local &&
                  (local.error ? (
                    <div className="chat-problem">
                      <span role="alert">
                        <CircleAlert size={14} aria-hidden="true" />
                        {possibleEcho
                          ? t("전송을 확인하지 못했어요.")
                          : t(local.error)}
                      </span>
                      {writable && (
                        <button onClick={() => void deliver(local)}>
                          <RotateCw size={13} aria-hidden="true" />
                          {t("재전송")}
                        </button>
                      )}
                      {writable &&
                        !draft.text &&
                        !draft.media &&
                        !possibleEcho && (
                          <button
                            onClick={() => {
                              change(local.draft);
                              discard(local.id);
                              list.current?.parentElement
                                ?.querySelector("textarea")
                                ?.focus();
                            }}
                          >
                            {t("수정")}
                          </button>
                        )}
                      <button
                        title={t("내 화면에서 실패한 항목 삭제")}
                        onClick={() => discard(local.id)}
                      >
                        {t("삭제")}
                      </button>
                    </div>
                  ) : (
                    <small role="status">{t("보내는 중…")}</small>
                  ))}
              </div>
            </article>
          );
        })}
      </div>
      {report && <ReportDialog target={report} close={() => setReport(null)} />}
      {writable ? (
        <ChatComposer
          members={
            server
              ? (members?.filter((m) => m.userId !== user) ?? [])
              : undefined
          }
          draft={draft}
          change={change}
          send={send}
        />
      ) : closed ? (
        closed
      ) : server || history.data ? (
        <p className="chat-readonly">
          <LockKeyhole size={15} aria-hidden="true" />
          {server
            ? t("읽기 전용 채널입니다.")
            : t("이 대화에 메시지를 보낼 수 없어요.")}
        </p>
      ) : null}
    </>
  );
}

function Body({
  text,
  names,
  user,
}: {
  text: string;
  names: Map<string, string>;
  user: string;
}) {
  const { t } = useDisplay();
  if (!text) return null;
  return (
    <p>
      {text.split(/(<@[^<>\s]+>|https?:\/\/[^<>\s]+)/gi).map((part, i) =>
        /^<@[^<>\s]+>$/.test(part) ? (
          <mark key={i} data-self={part.slice(2, -1) === user || undefined}>
            {"@"}
            {names.get(part.slice(2, -1)) ?? t("멤버")}
          </mark>
        ) : /^https?:\/\//i.test(part) && URL.canParse(part) ? (
          <a
            className="chat-url"
            key={i}
            href={part}
            target="_blank"
            rel="noopener noreferrer"
          >
            {part}
          </a>
        ) : (
          part
        ),
      )}
    </p>
  );
}
