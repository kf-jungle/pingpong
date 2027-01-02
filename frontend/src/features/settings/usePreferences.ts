import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMember } from "../account/account";
import { preferences, type Change } from "./notifications";
import { deviceKey } from "./notificationStream";

export function usePreferences() {
  const member = useMember();
  const key = ["notification-settings", member?.userId] as const;
  const query = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => preferences(undefined, signal),
    enabled: !!member,
    gcTime: 0,
    retry: 1,
    staleTime: 30000,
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
