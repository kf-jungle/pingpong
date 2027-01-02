import { useQuery } from "@tanstack/react-query";
import { useMember } from "../account/account";
import { preferences } from "./notifications";
const freshnessMs = 30_000;
export function usePreferences({ enabled = true, watchChat = false } = {}) {
  const member = useMember();
  const key = ["notification-settings", member?.userId] as const;
  const query = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => preferences(undefined, signal),
    enabled: !!member && enabled,
    gcTime: 0,
    retry: 1,
    staleTime: freshnessMs,
    // 현재 서버 채팅을 보고 있는 동안만 운영자가 바꾼 쓰기 권한을 다시 확인한다.
    refetchInterval: watchChat ? freshnessMs : false,
    refetchOnReconnect: watchChat ? "always" : true,
    refetchOnWindowFocus: watchChat ? "always" : true,
  });
  return { member, key, query };
}
