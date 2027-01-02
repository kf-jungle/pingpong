import { useMutation, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import {
  onboarding,
  request,
  useServerKey,
  type Onboarding,
  type ServerDetail,
} from "./serverApi";

export const maxRulesLength = 1000;

/** 바꿀 값만 담는다. null이면 지운다. */
export type OnboardingChanges = Partial<Pick<Onboarding, "rules">>;

function useOnboardingCache(serverId: string) {
  const key = useServerKey();
  const client = useQueryClient();
  return {
    set: (change: (old: Onboarding) => Onboarding) =>
      client.setQueryData<ServerDetail | null>(
        [...key, "detail", serverId],
        (old) => old && { ...old, onboarding: change(old.onboarding) },
      ),
    refresh: () =>
      void client.invalidateQueries({ queryKey: [...key, "detail", serverId] }),
  };
}

export function useUpdateOnboarding(serverId: string) {
  const cache = useOnboardingCache(serverId);
  return useMutation({
    mutationFn: (changes: OnboardingChanges) =>
      request("R068", onboarding, {
        params: { server_id: serverId },
        body: changes,
      }),
    networkMode: "always",
    onSuccess: (saved) => void cache.set(() => saved),
    // 저장된 뒤 응답만 끊겼을 수 있어 결과와 상관없이 다시 받는다.
    onSettled: cache.refresh,
  });
}

/** 화면에 보인 규칙을 읽었다고 저장한다. 실패하면 빨간 점이 남아 다음에 열 때 다시 보낸다. */
export function useSeenRules(serverId: string) {
  const cache = useOnboardingCache(serverId);
  return useMutation({
    mutationFn: (version: number) =>
      request("R147", z.undefined(), {
        params: { server_id: serverId },
        body: { rules_version: version },
      }),
    networkMode: "always",
    onSuccess: (_, version) => {
      // 보내는 사이에 규칙이 또 바뀌었으면 그 규칙은 아직 읽지 않았다.
      cache.set((old) =>
        old.rulesVersion === version ? { ...old, rulesUnread: false } : old,
      );
      // 저장하기 전에 보낸 조회가 늦게 끝나 빨간 점을 되살리지 않게 새로 받는다.
      cache.refresh();
    },
  });
}
