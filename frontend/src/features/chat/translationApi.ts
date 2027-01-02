import { z } from "zod";
import { create } from "zustand";
import { createApi } from "../../shared/api/client";
import { sessionFetch } from "../../shared/api/session";
import { currentMember, noteLoginRequired } from "../account/account";
import { memberPathId } from "../moderation/memberApi";
import type { Lang } from "../room/roomSchemas";

// 서버가 한 번에 받는 수. TranslateMessagesRequest.MAX_MESSAGES와 같다.
const BATCH_SIZE = 20;
// 채널을 열면 여러 글이 거의 동시에 보인다. 이만큼 모아 한 번에 요청한다.
const GATHER_MS = 50;

const api = createApi(sessionFetch);
const response = z.object({
  items: z.array(
    z.object({
      message_id: memberPathId,
      // 모르는 상태가 생겨도 원문을 보이면 되므로 값을 제한하지 않는다.
      status: z.string(),
      text: z.string().nullable(),
    }),
  ),
});

/** 오늘 번역 횟수를 다 쓴 회원. 글마다 알리지 않고 대화에 한 번만 안내하려고 따로 기억한다. */
const useLimit = create<{ reached: string | null }>(() => ({ reached: null }));
export function useTranslationLimit(user: string) {
  return useLimit((s) => s.reached === user);
}

const DAY_MS = 86_400_000;
const SEOUL_MS = 9 * 3_600_000;
/** 서버는 한국 시간 자정에 새로 센다. 화면을 계속 열어 두어도 그때 안내를 내린다. */
function reachLimit(user: string) {
  useLimit.setState({ reached: user });
  setTimeout(
    () => useLimit.setState({ reached: null }),
    DAY_MS - ((Date.now() + SEOUL_MS) % DAY_MS),
  );
}

/** 오늘은 다시 눌러도 번역할 수 없는 글 */
export class TranslationLimited extends Error {}

type Waiting = {
  id: string;
  resolve: (translation: string | null) => void;
  reject: (error: unknown) => void;
};
const queues = new Map<string, Waiting[]>();

/** 번역문을 준다. 번역하지 않는 글이면 `null`이고, 나중에 다시 해 볼 수 있으면 오류를 던진다. */
export function translateMessage(
  user: string,
  channelId: string,
  id: string,
  lang: Lang,
) {
  return new Promise<string | null>((resolve, reject) => {
    const key = JSON.stringify([user, channelId, lang]);
    const queue = queues.get(key) ?? [];
    queue.push({ id, resolve, reject });
    if (queues.has(key)) return;
    queues.set(key, queue);
    setTimeout(() => {
      queues.delete(key);
      for (let i = 0; i < queue.length; i += BATCH_SIZE)
        void request(user, channelId, lang, queue.slice(i, i + BATCH_SIZE));
    }, GATHER_MS);
  });
}

async function request(
  user: string,
  channelId: string,
  lang: Lang,
  batch: Waiting[],
) {
  try {
    const { items } = await api("R083", response, {
      params: { channel_id: memberPathId.parse(channelId) },
      body: { message_ids: batch.map((m) => m.id), lang },
    });
    if (items.some((item) => item.status === "limited")) reachLimit(user);
    const results = new Map(items.map((item) => [item.message_id, item]));
    for (const { id, resolve, reject } of batch) {
      const item = results.get(id);
      if (item?.status === "limited") reject(new TranslationLimited());
      else if (!item || item.status === "failed")
        reject(new Error("TRANSLATION_FAILED"));
      else resolve(item.status === "ok" ? item.text : null);
    }
  } catch (error) {
    // 이전 계정의 늦은 응답으로 새 계정을 로그아웃시키지 않는다.
    if (currentMember()?.userId === user) noteLoginRequired(error);
    for (const { reject } of batch) reject(error);
  }
}
