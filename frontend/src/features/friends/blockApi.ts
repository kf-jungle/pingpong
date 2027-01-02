import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { createApi } from "../../shared/api/client";
import { sessionFetch } from "../../shared/api/session";
import {
  currentMember,
  noteLoginRequired,
  useMember,
} from "../account/account";
import { refreshDms, showDmNotice } from "../dm/useDms";
import { memberPathId } from "../moderation/memberApi";
import { user } from "./friendApi";

const api = createApi((path, init) =>
  sessionFetch(path, { ...init, cache: "no-store" }),
);
function authError(error: unknown): never {
  noteLoginRequired(error);
  throw error;
}

export function listBlocks(signal: AbortSignal) {
  return api("R108", z.object({ items: z.array(user) }), { signal }).catch(
    authError,
  );
}
export function setBlocked(userId: string, blocked: boolean) {
  return api(blocked ? "R109" : "R110", z.undefined(), {
    params: { user_id: memberPathId.parse(userId) },
  }).catch(authError);
}

export function useBlocks(enabled = true) {
  const member = useMember();
  return useQuery({
    queryKey: ["blocks", member?.userId],
    queryFn: ({ signal }) => listBlocks(signal),
    enabled: enabled && !!member,
    gcTime: 0,
    retry: false,
  });
}

/** 차단은 친구 관계, 대화의 입력창, 받은 파티 초대까지 바꾸므로 모두 다시 읽는다. */
export function useSetBlocked(blocked: boolean) {
  const client = useQueryClient();
  const userId = useMember()?.userId;
  return useMutation({
    mutationFn: (target: string) => setBlocked(target, blocked),
    retry: false,
    networkMode: "always",
    // 결과가 반영되면 누른 단추가 먼저 사라질 수 있어 화면이 아니라 여기서 알린다.
    onSuccess: () => {
      if (!userId || currentMember()?.userId !== userId) return;
      showDmNotice(
        blocked
          ? "차단했어요. 차단 목록에서 해제할 수 있어요."
          : "차단을 해제했어요. 친구가 되려면 다시 요청해 주세요.",
      );
    },
    // 응답만 끊겨도 서버에는 반영됐을 수 있다.
    onSettled: () => {
      if (!userId || currentMember()?.userId !== userId) return;
      return Promise.all([
        ...["friends", "blocks", "room-invite-status"].map((key) =>
          client.invalidateQueries({ queryKey: [key, userId] }),
        ),
        refreshDms(client, userId),
      ]);
    },
  });
}
