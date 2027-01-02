import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  applyCounts,
  changePin,
  changeReaction,
  getPins,
  problem,
  watchActivity,
} from "./activityApi";
import { historyPage, onChange, type ChatMessage } from "./messageApi";

export function useActivity(
  user: string,
  channel: string,
  messages: ChatMessage[],
  append: (items: ChatMessage[]) => void,
  timeoutUntil?: string | null,
) {
  const [error, setError] = useState("");
  const pending = useRef(new Set<string>());
  const current = useRef(messages);
  useEffect(() => {
    current.current = messages;
  }, [messages]);
  const pins = useQuery({
    queryKey: ["pins", user, channel, timeoutUntil ?? null],
    queryFn: ({ signal }) => getPins(channel, signal),
    retry: false,
    gcTime: 0,
  });
  const { refetch } = pins;
  const requests = useRef(new Set<AbortController>());
  useEffect(() => {
    const active = requests.current;
    return () => {
      for (const c of active) c.abort();
      active.clear();
    };
  }, []);
  const sync = useCallback(
    async (m: ChatMessage) => {
      const c = new AbortController();
      requests.current.add(c);
      try {
        const page = await historyPage(
          channel,
          {
            include_threads: "true",
            after: String(BigInt(m.seq) - 1n),
            through: m.seq,
            limit: "1",
          },
          c.signal,
        );
        if (!c.signal.aborted)
          append(page.items.filter((item) => item.id === m.id));
      } catch (e) {
        if (!c.signal.aborted) setError(problem(e));
      } finally {
        requests.current.delete(c);
      }
    },
    [channel, append],
  );
  useEffect(
    () =>
      watchActivity((owner, event) => {
        if (user !== owner) return;
        if (!event) {
          void refetch();
          return;
        }
        if (event.data.channel_id !== channel) return;
        if (event.type === "thread.shared") {
          if (event.data.message.channelId === channel)
            append([event.data.message]);
          return;
        }
        if (event.type === "pin.updated") {
          append([event.data.notice]);
          void refetch();
          return;
        }
        const v = event.data;
        const m = current.current.find((item) => item.id === v.message_id);
        if (!m) return;
        if (v.version > (m.version ?? 0) + 1) {
          void sync(m);
          return;
        }
        const next = applyCounts(m, v);
        if (next !== m) append([next]);
      }),
    [user, channel, append, refetch, sync],
  );
  useEffect(
    () =>
      onChange((owner, event) => {
        if (
          owner === user &&
          event?.channelId === channel &&
          pins.data?.items.some((m) => m.id === event.id)
        )
          void refetch();
      }),
    [user, channel, pins.data, refetch],
  );
  async function react(m: ChatMessage, emoji: string) {
    if (pending.current.has(m.id)) return;
    pending.current.add(m.id);
    setError("");
    const add = !m.reactions?.some((r) => r.emoji === emoji && r.mine);
    try {
      await changeReaction(m, emoji, add);
      // 소켓을 잃어도 내 선택을 복구한다. 대상 글 한 건만 읽는다.
      const now = current.current.find((item) => item.id === m.id);
      if (
        now &&
        !!now.reactions?.some((r) => r.emoji === emoji && r.mine) !== add
      )
        await sync(m);
    } catch (e) {
      setError(problem(e));
      void refetch();
    } finally {
      pending.current.delete(m.id);
    }
  }
  async function pin(m: ChatMessage, add: boolean) {
    if (pending.current.has(m.id)) return;
    pending.current.add(m.id);
    setError("");
    try {
      await changePin(m, add);
    } catch (e) {
      setError(problem(e));
    } finally {
      pending.current.delete(m.id);
      void refetch();
    }
  }
  return {
    pins: pins.isError ? undefined : pins.data,
    pin,
    react,
    error,
    setError,
  };
}
