import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMember } from "../account/account";
import { preferences, type Change } from "./notifications";
import { deviceKey } from "./notificationStream";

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

export function useSettingsEditor() {
  const { member, query, key } = usePreferences();
  const client = useQueryClient();
  const p = query.data;
  const save = useMutation({
    mutationFn: async (change: Change) => {
      await client.cancelQueries({ queryKey: key });
      return preferences(change);
    },
    onSuccess: (data) => {
      if (data.userId !== p?.userId) return;
      client.setQueryData(key, data);
      try {
        localStorage.setItem(
          deviceKey(data.userId) + ":updated",
          String(Date.now()),
        );
      } catch {
        return;
      }
    },
  });
  return { member, query, p, save };
}
