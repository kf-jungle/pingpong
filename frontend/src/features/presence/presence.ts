import type { Query, QueryClient, QueryKey } from "@tanstack/react-query";
import { z } from "zod";
import { noteStatus } from "../account/account";
import { fetchMe } from "../account/accountApi";

export const statuses = {
  online: "온라인",
  away: "자리 비움",
  in_game: "게임 중",
  dnd: "방해 금지",
  offline: "오프라인",
} as const;
export type Status = keyof typeof statuses;

/** 서버에 새 값이 먼저 생길 수 있다. 모르는 값은 다른 상태로 바꿔 보이지 않는다. */
export function knownStatus(status: string | undefined): Status | null {
  return status && Object.hasOwn(statuses, status) ? (status as Status) : null;
}

const updated = z.object({
  type: z.literal("presence.updated"),
  data: z.object({ user_id: z.string().min(1), status: z.string() }),
});
type Person = { userId: string; status?: string };

const received = new Map<string, { order: number; status: string }>();
let order = 0;

/**
 * 목록을 읽기 직전에 부른다. 돌려준 함수는 읽는 동안 이벤트로 온 상태를 응답에 덮어쓴다.
 * 늦게 온 응답에는 이벤트보다 이전의 상태가 들어 있을 수 있다.
 */
export function trackPresence() {
  const start = order;
  return <P extends Person>(people: P[]) =>
    people.map((person) => {
      const event = received.get(person.userId);
      return event && event.order > start
        ? { ...person, status: event.status }
        : person;
    });
}

/** 활동 상태 이벤트면 열려 있는 목록에 반영하고 true를 돌려준다. */
export function receivePresence(
  client: QueryClient,
  user: string,
  value: unknown,
) {
  const event = updated.safeParse(value);
  if (!event.success) return false;
  const { user_id, status } = event.data.data;
  received.set(user_id, { order: ++order, status });
  const change = (people: Person[] = []) =>
    people.some((p) => p.userId === user_id)
      ? people.map((p) => (p.userId === user_id ? { ...p, status } : p))
      : undefined;
  // 값을 쓰면 조회 오류가 지워진다. 읽지 못한 목록과 이 사람이 없는 목록은 건드리지 않는다.
  const readable = (query: Query) => query.state.status === "success";
  client.setQueriesData<{ items: Person[] }>(
    { queryKey: ["friends", user, false], predicate: readable },
    (old) => {
      const items = change(old?.items);
      return items && { ...old, items };
    },
  );
  client.setQueriesData<{ members: Person[] }>(
    { queryKey: ["server-members"], predicate: readable },
    (old) => {
      const members = change(old?.members);
      return members && { ...old, members };
    },
  );
  // 내 다른 기기에서 바꾼 상태다.
  if (user_id === user) noteStatus(user, status);
  return true;
}

/**
 * 처음 읽는 중이면 invalidateQueries는 새로 요청하지 않고 그 응답을 기다린다.
 * 그 응답은 소켓이 연결되기 전의 상태일 수 있어 취소하고 다시 읽는다.
 */
async function reread(client: QueryClient, queryKey: QueryKey) {
  await client.cancelQueries({ queryKey });
  await client.invalidateQueries({ queryKey });
}

/** 연결이 없던 동안 바뀐 상태는 이벤트로 오지 않으므로 열린 목록과 내 상태를 다시 읽는다. */
export function refreshPresence(client: QueryClient, user: string) {
  void reread(client, ["friends", user, false]);
  void reread(client, ["server-members"]);
  const latest = trackPresence();
  void fetchMe().then(
    (me) => {
      const status = latest([me])[0].status;
      if (status) noteStatus(me.userId, status);
    },
    // 읽지 못하면 지금 값을 둔다. 세션이 교체되는 순간에도 거절되므로 로그아웃으로 보지 않는다.
    () => undefined,
  );
}
