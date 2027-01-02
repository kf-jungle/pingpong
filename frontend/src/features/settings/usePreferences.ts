import { useQuery } from "@tanstack/react-query";
import { useMember } from "../account/account";
import { preferences } from "./notifications";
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
