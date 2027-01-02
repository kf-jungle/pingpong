import type { QueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { noteStatus } from "../account/account";

export const statuses = {
  online: "온라인",
  away: "자리 비움",
  in_game: "게임 중",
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

/** 활동 상태 이벤트면 열려 있는 목록에 반영하고 true를 돌려준다. */
export function receivePresence(
  client: QueryClient,
  user: string,
  value: unknown,
) {
  const event = updated.safeParse(value);
  if (!event.success) return false;
  const { user_id, status } = event.data.data;
  const change = (people: Person[]) =>
    people.map((p) => (p.userId === user_id ? { ...p, status } : p));
  client.setQueryData<{ items: Person[] }>(
    ["friends", user, false],
    (old) => old && { ...old, items: change(old.items) },
  );
  client.setQueriesData<{ members: Person[] }>(
    { queryKey: ["server-members"] },
    (old) => old && { ...old, members: change(old.members) },
  );
  // 내 다른 기기에서 바꾼 상태다.
  if (user_id === user) noteStatus(user, status);
  return true;
}

/** 연결이 없던 동안 바뀐 상태는 이벤트로 오지 않으므로 열린 목록을 다시 읽는다. */
export function refreshPresence(client: QueryClient, user: string) {
  void client.invalidateQueries({ queryKey: ["friends", user, false] });
  void client.invalidateQueries({ queryKey: ["server-members"] });
}
