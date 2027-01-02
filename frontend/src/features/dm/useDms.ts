import { watchActivity } from "../chat/activityApi";
import { useNavigate } from "react-router";
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
  type QueryClient,
  type QueryKey,
} from "@tanstack/react-query";
import { create } from "zustand";
import { currentMember, useMember } from "../account/account";
import {
  onChange,
  subscribeMessages,
  type ChatMessage,
} from "../chat/messageApi";
import {
  dmPath,
  getDm,
  hideDm,
  leaveDm,
  listDms,
  noAccess,
  type Dm,
  type DmPage,
} from "./dmApi";

type Pages = InfiniteData<DmPage, string | null>;
const listKey = (user: string | undefined) => ["dms", user] as const;

// 더 보는 사이 순서가 바뀌면 같은 대화가 두 쪽에 올 수 있다.
function unique({ pages }: Pages) {
  const items = pages.flatMap((page) => page.items);
  return [...new Map(items.map((dm) => [dm.channelId, dm])).values()];
}

// 계정이 바뀌면 키가 달라지고, 보는 화면이 없어진 이전 계정의 목록은 바로 지워진다.
export function useDms() {
  const user = useMember()?.userId;
  return useInfiniteQuery({
    queryKey: listKey(user),
    queryFn: ({ pageParam, signal }) => listDms(pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextBefore,
    select: unique,
    enabled: !!user,
    gcTime: 0,
    retry: false,
  });
}

export function useDm(channelId: string | null) {
  const user = useMember()?.userId;
  const client = useQueryClient();
  const query = useQuery<Dm>({
    queryKey: ["dm", user, channelId],
    queryFn: ({ signal }) => getDm(channelId!, signal),
    enabled: !!user && !!channelId,
    // 목록에서 열면 제목이 늦게 바뀌지 않게 이미 받은 정보를 먼저 보여 준다.
    placeholderData: () =>
      client
        .getQueryData<Pages>(listKey(user))
        ?.pages.flatMap((page) => page.items)
        .find((dm) => dm.channelId === channelId),
    gcTime: 0,
    // 대화는 열렸는데 제목과 단추만 빠진 채 남지 않게 한 번 더 시도한다.
    retry: (count, error) => count < 1 && !noAccess(error),
  });
  const denied = noAccess(query.error);
  return {
    // 나간 그룹의 이름과 참여자는 이미 받았더라도 더 보여 주지 않는다.
    dm: denied ? undefined : query.data,
    failed: query.isError && !query.data && !denied,
    retry: () => void query.refetch(),
  };
}

/**
 * 진행 중인 조회를 버리고 다시 읽는다.
 *
 * 처음 받는 중이면 invalidateQueries만으로는 새로 요청하지 않고 그 응답을 기다린다. 그 응답은 방금 온 글이나
 * 변경보다 먼저 만들어졌을 수 있다.
 */
async function reread(client: QueryClient, ...keys: QueryKey[]) {
  await Promise.all(
    keys.map(async (queryKey) => {
      await client.cancelQueries({ queryKey });
      await client.invalidateQueries({ queryKey });
    }),
  );
}

/** 대화방을 주지 않으면 이 회원의 모든 대화를 다시 읽는다. */
export function refreshDms(
  client: QueryClient,
  user: string,
  channelId?: string,
) {
  const one = channelId ? [channelId] : [];
  return reread(
    client,
    listKey(user),
    ["dm", user, ...one],
    ["direct-messages", user, ...one],
  );
}

/** 바꾼 결과를 바로 보여 주고, 그사이 다른 참여자가 바꾼 것이 있을 수 있어 다시 읽는다. */
export async function saveDm(client: QueryClient, user: string, dm: Dm) {
  const queryKey = ["dm", user, dm.channelId];
  // 조회를 취소하면 그 조회를 시작할 때의 값으로 돌아간다. 먼저 취소해야 아래에서 적은 값이 남는다.
  await client.cancelQueries({ queryKey });
  client.setQueryData(queryKey, dm);
  await reread(client, queryKey, listKey(user));
}

/** 서버 목록과 같은 기준이다. 시각이 같으면 대화방 번호로 정한다. */
function later(a: ChatMessage, b: ChatMessage) {
  // 서버의 UTC 시각은 소수 자릿수가 달라진다. 끝의 Z를 떼면 글자 순서가 시각 순서와 같다.
  const [x, y] = [a, b].map((item) => item.createdAt.replace(/Z$/, ""));
  return x === y ? a.channelId > b.channelId : x > y;
}

/** 새 글이 온 대화를 서버 목록과 같은 자리로 올린다. */
function receiveDm(client: QueryClient, user: string, message: ChatMessage) {
  const queryKey = listKey(user);
  const data = client.getQueryData<Pages>(queryKey);
  const found = data?.pages
    .flatMap((page) => page.items)
    .find((dm) => dm.channelId === message.channelId);
  if (
    !data ||
    !found ||
    // 진행 중인 조회는 이 글보다 먼저 만들어진 응답일 수 있다.
    client.isFetching({ queryKey }) ||
    // 다음 쪽은 이 대화의 뒤부터 온다. 자리가 바뀌면 이미 본 대화만 다시 온다.
    data.pages.some((page) => page.nextBefore === message.channelId)
  ) {
    void reread(client, queryKey);
    return;
  }
  if (found.lastMessage && BigInt(found.lastMessage.seq) >= BigInt(message.seq))
    return;
  const latest = { ...found, lastMessage: message };
  // 대화방이 다르면 저장된 순서와 다르게 도착할 수 있다. 이 글보다 먼저 저장된 첫 대화의 앞에 둔다.
  // 글이 없는 대화는 방금 만든 것이라 새 글보다 이르다고 본다.
  const next = data.pages
    .flatMap((page) => page.items)
    .find(
      (dm) => dm === found || !dm.lastMessage || later(message, dm.lastMessage),
    );
  client.setQueryData<Pages>(queryKey, {
    ...data,
    pages: data.pages.map((page) => ({
      ...page,
      items: page.items.flatMap((dm) => [
        ...(dm === next ? [latest] : []),
        ...(dm.channelId === message.channelId ? [] : [dm]),
      ]),
    })),
  });
}

/** 새 글과 수정·삭제를 대화 목록의 마지막 글에 반영한다. */
export function watchDms(client: QueryClient, user: string) {
  const queryKey = listKey(user);
  const changed = new Set<string>();
  const stopMessages = subscribeMessages((owner, _, items) => {
    if (owner !== user) return;
    for (const item of items) {
      if (!item.direct || item.deleted || (item.root && !item.shared)) continue;
      // 수정·삭제가 먼저 왔으면 이 글의 내용은 이미 옛것이다.
      if (changed.has(item.id)) void reread(client, queryKey);
      else receiveDm(client, user, item);
    }
  });
  const stopShare = watchActivity((owner, event) => {
    if (owner !== user || event?.type !== "thread.shared") return;
    const listed = client
      .getQueryData<Pages>(queryKey)
      ?.pages.some((page) =>
        page.items.some((dm) => dm.channelId === event.data.channel_id),
      );
    if (listed) void reread(client, queryKey);
  });
  const stopChanges = onChange((owner, change) => {
    if (owner !== user) return;
    if (!change) {
      // 다시 연결됐다. 열어 둔 대화의 글은 대화 화면이 직접 다시 읽는다.
      void reread(client, queryKey, ["dm", user]);
      return;
    }
    const dm = client
      .getQueryData<Pages>(queryKey)
      ?.pages.flatMap((page) => page.items)
      .find((item) => item.channelId === change.channelId);
    if (dm) changed.add(change.id);
    // 지우면 그 앞의 글이 마지막 글이 되고 대화 순서도 바뀌어 목록을 다시 읽는다.
    // 진행 중인 조회는 이 변경보다 먼저 만들어진 응답일 수 있다.
    if (dm?.lastMessage?.id === change.id || client.isFetching({ queryKey }))
      void reread(client, queryKey);
  });
  return () => {
    stopShare();
    stopMessages();
    stopChanges();
  };
}

// 숨기거나 나가면 화면이 목록으로 바뀐다. 결과 안내는 그 뒤에도 보여야 한다.
const useNotice = create<{ text: string | null }>(() => ({ text: null }));
let noticeTimer: ReturnType<typeof setTimeout> | undefined;
export function showDmNotice(text: string) {
  clearTimeout(noticeTimer);
  useNotice.setState({ text });
  noticeTimer = setTimeout(() => useNotice.setState({ text: null }), 4000);
}
export const useDmNotice = () => useNotice((state) => state.text);

const closing = {
  hide: {
    request: hideDm,
    notice: "목록에서 숨겼어요. 새 메시지가 오면 다시 보여요.",
  },
  leave: { request: leaveDm, notice: "그룹에서 나갔어요." },
};
/** 대화를 숨기거나 나간다. 보고 있던 대화면 목록으로 간다. */
export function useCloseDm(action: keyof typeof closing) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const userId = useMember()?.userId;
  const { request, notice } = closing[action];
  return useMutation({
    mutationFn: request,
    retry: false,
    networkMode: "always",
    // 나가면 응답보다 변경 알림이 먼저 와서 누른 단추가 사라질 수 있다. 그래도 목록으로 보낸다.
    onSuccess: async (_, channelId) => {
      if (!userId || currentMember()?.userId !== userId) return;
      if (location.pathname + location.search === dmPath(channelId))
        void navigate("/screens/dm", { replace: true });
      showDmNotice(notice);
      // 이어지는 목록 조회가 실패해도 나간 그룹의 이름과 마지막 글이 남지 않게 먼저 뺀다.
      const queryKey = listKey(userId);
      await client.cancelQueries({ queryKey });
      client.setQueryData<Pages>(
        queryKey,
        (data) =>
          data && {
            ...data,
            pages: data.pages.map((page) => ({
              ...page,
              items: page.items.filter((dm) => dm.channelId !== channelId),
            })),
          },
      );
    },
    // 응답만 끊겨도 서버에는 반영됐을 수 있다.
    onSettled: () => {
      if (userId && currentMember()?.userId === userId)
        return refreshDms(client, userId);
    },
  });
}
