import {
  useCallback,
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
import { RoomInviteCard } from "./RoomInviteCard";
import { ChatComposer } from "./ChatComposer";
import { ScheduleEditor, MySchedules, Attachment } from "./Schedule";
import { useSearchPosition } from "./useSearchPosition";
import { MessageFinder } from "./MessageFinder";
import { emptyDraft, messageBody, type Draft } from "./mentionDraft";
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
  return (
    <div className="chat-toolbar">
      <button
        type="button"
        className="chat-mentions"
        aria-pressed={mentionsOnly}
        aria-label="내 멘션"
        title={
          mentionsOnly ? "모든 메시지 보기" : "불러온 대화에서 내 멘션만 보기"
        }
        onClick={toggle}
      >
        <AtSign size={17} aria-hidden="true" /> <span>내 멘션</span>
      </button>
      <ChannelNotifications target={selected} />
    </div>
  );
}
export function ChannelChat({
  searchSlot,
  title,
  nav,
  mentionsOnly,
  showAll,
  closed,
}: {
  searchSlot?: HTMLElement | null;
  title?: string;
  nav: Navigation;
  mentionsOnly: boolean;
  showAll: () => void;
  /** 내가 차단한 상대처럼 이유를 아는 DM은 입력창 대신 이 안내를 보인다. */
  closed?: ReactNode;
}) {
  const member = useMember();
  const { query, channel: selected, channelId: id } = nav;
  const p = query.data;
  if (!member)
    return <p className="pg-s">로그인하면 채널 대화를 볼 수 있어요.</p>;
  if (nav.direct && id)
    return (
      <section className="channel-chat" aria-label="개인 대화">
        <Timeline
          searchSlot={searchSlot}
          key={JSON.stringify([member.userId, id])}
          title={title ?? "현재 대화"}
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
            채널 다시 불러오기
          </button>
        ) : (
          "채널을 불러오는 중이에요."
        )}
      </div>
    );
  if (!id || !selected)
    return (
      <div className="pg-s web-empty" role="status">
        {id ? "이 채널을 볼 수 없어요." : "참여 중인 텍스트 채널이 없어요."}
        <button className="btn" onClick={() => void query.refetch()}>
          채널 다시 불러오기
        </button>
      </div>
    );
  return (
    <section className="channel-chat" aria-label="채널 대화">
      <Timeline
        searchSlot={searchSlot}
        key={JSON.stringify([p.userId, id])}
        mentionsOnly={mentionsOnly}
        showAll={showAll}
        self={member.nickname}
        user={p.userId}
        title={title ?? selected.channelName ?? "현재 채널"}
        server={selected.serverId}
        channel={id}
        writable={selected.canWrite === true}
      />
    </section>
  );
}

type Props = {
  searchSlot?: HTMLElement | null;
  title: string;
  user: string;
  channel: string;
  server?: string;
  writable?: boolean;
  self: string;
  mentionsOnly: boolean;
  showAll: () => void;
  closed?: ReactNode;
};
const time = new Intl.DateTimeFormat("ko-KR", {
  month: "numeric",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});
const todayTime = new Intl.DateTimeFormat("ko-KR", {
  hour: "numeric",
  minute: "2-digit",
});
export function MessageTime({ value }: { value: string }) {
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
  searchSlot,
  title,
  channel,
  server,
  user,
  writable: channelWritable,
  self,
  mentionsOnly,
  showAll,
  closed,
}: Props) {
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
  const roster = useQuery({
    queryKey: ["chat-members", user, server],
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
  const [planning, plan] = useState(false);
  const [notice, announce] = useState("");
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => announce(""), 3500);
    return () => clearTimeout(timer);
  }, [notice]);
  const { current, context, clear } = useSearchPosition({ user, channel });
  const focusId = current?.id;
  const contextItems = context.isError ? undefined : context.data;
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
        focusId
          ? (contextItems ?? [])
          : (history.data?.pages.flatMap((p) => p.items) ?? []),
        focusId
          ? live.filter((m) => contextItems?.some((v) => v.id === m.id))
          : live,
      ).filter((m) => !deleted.has(m.id)),
    [history.data, live, deleted, focusId, contextItems],
  );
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
    if (focusId) return messages as (ChatMessage | Outgoing)[];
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
  }, [messages, outgoing, mentionsOnly, user, focusId]);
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
      const m = await sendMessage(channel, item.id, item.text);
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
    if (focusId) clear();
    pinned.current = true;
    showAll();
    change(emptyDraft);
    setOutgoing((items) => [...items, item]);
    void deliver(item);
  }
  useLayoutEffect(() => {
    pinned.current = true;
    anchor.current = null;
  }, [mentionsOnly, focusId]);
  useLayoutEffect(() => {
    const el = list.current;
    if (!el) return;
    if (focusId) {
      el.querySelector("[data-found]")?.scrollIntoView({ block: "center" });
      return;
    }
    const pages = history.data?.pages.length ?? 0;
    if (anchor.current && pages > previousPages.current) {
      el.scrollTop =
        anchor.current.top + el.scrollHeight - anchor.current.height;
      anchor.current = null;
    } else if (pinned.current || !previousPages.current)
      el.scrollTop = el.scrollHeight;
    previousPages.current = pages;
  }, [rows, history.data, focusId]);
  function older() {
    const el = list.current;
    if (focusId || !el || !history.hasNextPage || history.isFetching) return;
    anchor.current = { height: el.scrollHeight, top: el.scrollTop };
    pinned.current = false;
    void history.fetchNextPage();
  }
  if (history.error instanceof ApiError && history.error.status === 403)
    return (
      <p role="alert">
        {server
          ? "더 이상 이 채널을 읽을 수 없어요."
          : "이 대화를 볼 수 없어요."}
      </p>
    );
  if (!history.data && history.isError)
    return (
      <div role="alert">
        대화를 불러오지 못했어요.{" "}
        <button className="btn" onClick={() => void reloadHistory()}>
          다시 시도
        </button>
      </div>
    );
  return (
    <>
      <div className="plan-tools">
        {notice && (
          <button role="status" onClick={() => announce("")}>
            {notice} ×
          </button>
        )}
        {current && (
          <button onClick={clear}>
            <ArrowDown size={14} />
            최신 글로
          </button>
        )}
        <MessageFinder
          searchSlot={searchSlot}
          user={user}
          channel={channel}
          server={server}
          showAll={showAll}
        />
      </div>
      {planning && (
        <ScheduleEditor
          channel={channel}
          title={title}
          initial={messageBody(draft)}
          names={names}
          close={() => plan(false)}
          done={() => {
            plan(false);
            change(emptyDraft);
            announce("예약했어요");
          }}
        />
      )}
      {reloadFailed && (
        <div role="alert">
          최신 대화를 불러오지 못했어요. 마지막으로 확인한 대화를 표시합니다.{" "}
          <button className="btn" onClick={() => void reloadHistory()}>
            다시 시도
          </button>
        </div>
      )}
      {!current && below && (
        <button
          className="chat-latest"
          onClick={() => {
            if (list.current)
              list.current.scrollTop = list.current.scrollHeight;
          }}
        >
          <ArrowDown size={14} /> 최신 글
        </button>
      )}
      <div
        ref={list}
        className="chat-timeline"
        role="log"
        aria-label="메시지 목록"
        aria-live="polite"
        onScroll={(e) => {
          const el = e.currentTarget;
          pinned.current =
            el.scrollHeight - el.scrollTop - el.clientHeight < 48;
          setBelow(!pinned.current);
          if (el.scrollTop < 24 && !history.isFetchNextPageError) older();
        }}
      >
        {!current && history.hasNextPage && (
          <button
            className="chat-older"
            onClick={older}
            disabled={history.isFetching}
          >
            {history.isFetchNextPageError
              ? "이전 메시지 다시 불러오기"
              : history.isFetchingNextPage
                ? "불러오는 중…"
                : "이전 메시지 보기"}
          </button>
        )}
        {current &&
          (context.isError || deleted.has(current.id) || context.isPending) && (
            <p role="status">
              {context.isPending
                ? "메시지 위치를 찾고 있어요."
                : "이 메시지를 더 이상 볼 수 없어요."}
            </p>
          )}
        {!current && !rows.length && (
          <p className="chat-empty">
            {history.isPending
              ? "대화를 불러오는 중이에요."
              : mentionsOnly
                ? "불러온 대화에 내 멘션이 없어요."
                : writable
                  ? "첫 메시지를 남겨 보세요."
                  : "아직 메시지가 없어요."}
          </p>
        )}
        {rows.map((m) => {
          if ("joined" in m && m.joined)
            return (
              <article key={m.id} className="chat-joined">
                <p>
                  <strong>{m.nickname}</strong>님이 들어왔어요
                  <MessageTime value={m.createdAt} />
                </p>
                {m.text && <Body text={m.text} names={names} user={user} />}
              </article>
            );
          const local = "draft" in m ? m : null;
          const nickname = "nickname" in m ? m.nickname : self;
          const mine = !("authorId" in m) || m.authorId === user;
          // 소켓에는 요청 ID가 없다. 같은 글이 보이면 본문만 접고 요청을 임의로 성공 처리하지 않는다.
          const possibleEcho =
            local &&
            messages.some(
              (other) =>
                other.authorId === user &&
                other.text === local.text &&
                BigInt(other.seq) > BigInt(local.after),
            );
          if (possibleEcho && !local.error) return null;
          return (
            <article
              key={m.id}
              className={mine ? "chat-mine" : ""}
              data-found={m.id === focusId || undefined}
              data-local={local ? true : undefined}
            >
              <div aria-hidden="true" className="chat-avatar">
                {Array.from(nickname)[0]}
              </div>
              <div>
                <strong>{nickname}</strong>
                {mine && <small>나</small>}
                <MessageTime value={m.createdAt} />
                {"roomInvite" in m && m.roomInvite ? (
                  <RoomInviteCard
                    invite={m.roomInvite}
                    mine={mine}
                    owner={user}
                  />
                ) : possibleEcho ? (
                  <details>
                    <summary>같은 내용의 글이 있어요. 전송한 내용 보기</summary>
                    <Body text={m.text} names={names} user={user} />
                  </details>
                ) : (
                  <Body text={m.text} names={names} user={user} />
                )}
                {"files" in m &&
                  m.files?.map((file) => (
                    <Attachment key={file.id} file={file} />
                  ))}
                {"authorId" in m && m.editedAt && <small>수정됨</small>}
                {"authorId" in m && (!mine || !m.roomInvite) && (
                  <MessageActions
                    names={names}
                    user={user}
                    message={m}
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
                          ? "전송을 확인하지 못했어요."
                          : local.error}
                      </span>
                      {writable && (
                        <button onClick={() => void deliver(local)}>
                          <RotateCw size={13} aria-hidden="true" />
                          재전송
                        </button>
                      )}
                      {writable && !draft.text && !possibleEcho && (
                        <button
                          onClick={() => {
                            change(local.draft);
                            discard(local.id);
                            list.current?.parentElement
                              ?.querySelector("textarea")
                              ?.focus();
                          }}
                        >
                          수정
                        </button>
                      )}
                      <button
                        title="내 화면에서 실패한 항목 삭제"
                        onClick={() => discard(local.id)}
                      >
                        삭제
                      </button>
                    </div>
                  ) : (
                    <small role="status">보내는 중…</small>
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
          schedule={() => plan(true)}
          send={send}
        />
      ) : closed ? (
        closed
      ) : server || history.data ? (
        <p className="chat-readonly">
          <LockKeyhole size={15} aria-hidden="true" />
          {server
            ? "읽기 전용 채널입니다."
            : "이 대화에 메시지를 보낼 수 없어요."}
        </p>
      ) : null}
      <div className="plan-bottom">
        {writable && messageBody(draft).length <= 4000 && (
          <small className="chat-keys">Enter 전송 · Shift + Enter 줄바꿈</small>
        )}
        <MySchedules
          user={user}
          title={title}
          channel={channel}
          names={names}
        />
      </div>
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
  return (
    <p>
      {text.split(/(<@[^<>\s]+>)/g).map((part, i) =>
        /^<@[^<>\s]+>$/.test(part) ? (
          <mark key={i} data-self={part.slice(2, -1) === user || undefined}>
            {"@"}
            {names.get(part.slice(2, -1)) ?? "멤버"}
          </mark>
        ) : (
          part
        ),
      )}
    </p>
  );
}
