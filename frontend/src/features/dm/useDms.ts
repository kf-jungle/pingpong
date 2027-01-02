import { useNavigate } from "react-router";
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
  type QueryClient,
} from "@tanstack/react-query";
import { create } from "zustand";
import { currentMember, useMember } from "../account/account";
import type { ChatMessage } from "../chat/messageApi";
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
  // 나간 그룹의 이름과 참여자는 이미 받았더라도 더 보여 주지 않는다.
  return noAccess(query.error) ? undefined : query.data;
}

/** 대화방을 주지 않으면 이 회원의 모든 대화를 다시 읽는다. */
export function refreshDms(
  client: QueryClient,
  user: string,
  channelId?: string,
) {
  const one = channelId ? [channelId] : [];
  return Promise.all([
    client.invalidateQueries({ queryKey: listKey(user) }),
    client.invalidateQueries({ queryKey: ["dm", user, ...one] }),
    client.invalidateQueries({ queryKey: ["direct-messages", user, ...one] }),
  ]);
}

/** 바꾼 결과를 바로 보여 주고, 그사이 다른 참여자가 바꾼 것이 있을 수 있어 다시 읽는다. */
export function saveDm(client: QueryClient, user: string, dm: Dm) {
  const queryKey = ["dm", user, dm.channelId];
  client.setQueryData(queryKey, dm);
  return Promise.all([
    client.invalidateQueries({ queryKey }),
    client.invalidateQueries({ queryKey: listKey(user) }),
  ]);
}

/** 새 글이 온 대화를 맨 위로 올린다. */
export function receiveDm(
  client: QueryClient,
  user: string,
  message: ChatMessage,
) {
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
    void client.invalidateQueries({ queryKey });
    return;
  }
  if (found.lastMessage && BigInt(found.lastMessage.seq) >= BigInt(message.seq))
    return;
  const latest = { ...found, lastMessage: message };
  client.setQueryData<Pages>(queryKey, {
    ...data,
    pages: data.pages.map((page, index) => ({
      ...page,
      items: [
        ...(index ? [] : [latest]),
        ...page.items.filter((dm) => dm.channelId !== message.channelId),
      ],
    })),
  });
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
    onSuccess: (_, channelId) => {
      if (!userId || currentMember()?.userId !== userId) return;
      if (location.pathname + location.search === dmPath(channelId))
        void navigate("/screens/dm", { replace: true });
      showDmNotice(notice);
    },
    // 응답만 끊겨도 서버에는 반영됐을 수 있다.
    onSettled: () => {
      if (userId && currentMember()?.userId === userId)
        return refreshDms(client, userId);
    },
  });
}
