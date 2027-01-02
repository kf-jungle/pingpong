import { useEffect } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { ApiError } from "../../shared/api/client";
import {
  onboarding,
  request,
  serverError,
  useServerKey,
  type Onboarding,
  type ServerDetail,
} from "./serverApi";

export const maxRulesLength = 1000;
export const maxWelcomeLength = 300;

/** 바꿀 값만 담는다. null이면 지운다. */
export type OnboardingChanges = Partial<
  Pick<Onboarding, "rules" | "welcomeChannelId" | "welcomeText">
>;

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
      client.invalidateQueries({ queryKey: [...key, "detail", serverId] }),
  };
}

export function useUpdateOnboarding(serverId: string) {
  const cache = useOnboardingCache(serverId);
  return useMutation({
    mutationFn: ({ rules, welcomeChannelId, welcomeText }: OnboardingChanges) =>
      request("R068", onboarding, {
        params: { server_id: serverId },
        // 값이 undefined인 필드는 JSON에 실리지 않는다.
        body: {
          rules,
          welcome_channel_id: welcomeChannelId,
          welcome_text: welcomeText,
        },
      }),
    networkMode: "always",
    onSuccess: (saved) => void cache.set(() => saved),
    // 저장된 뒤 응답만 끊겼을 수 있어 결과와 상관없이 다시 받는다.
    // 실패했으면 지금 값을 알 때까지 저장 중으로 두어 옛 값을 보고 고치지 못하게 한다.
    onSettled: (_saved, error) => {
      const again = cache.refresh();
      return error ? again : undefined;
    },
  });
}

export function onboardingError(error: unknown) {
  switch (error instanceof ApiError ? error.code : undefined) {
    case "NOT_FOUND":
      return "고른 채널을 찾을 수 없어요. 다른 채널을 골라 주세요.";
    case "INVALID_REQUEST":
      return "저장할 수 없는 글자가 있어요. 내용을 확인해 주세요.";
    default:
      return serverError(error);
  }
}

/**
 * 화면에 보인 규칙을 읽었다고 저장해 빨간 점을 지운다. 실패하면 점이 남아 다음에 열 때 다시 보낸다.
 *
 * 규칙을 고치는 중이면 `shown`을 끈다. 그사이 다른 사람이 바꾼 규칙은 화면에 보이지 않는다.
 */
export function useSeenRules(
  serverId: string,
  { rulesVersion, rulesUnread }: Onboarding,
  shown = true,
) {
  const cache = useOnboardingCache(serverId);
  const { mutate } = useMutation({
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
      void cache.refresh();
    },
  });
  useEffect(() => {
    if (shown && rulesUnread) mutate(rulesVersion);
  }, [mutate, rulesUnread, rulesVersion, shown]);
}
