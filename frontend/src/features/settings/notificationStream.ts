import { emitMessages, parseCreated, recover } from "../chat/messageApi";
import { ApiError } from "../../shared/api/client";
import { apiOrigin } from "../../shared/api/session";
import {
  compact,
  notice,
  preview,
  recoveredNotice,
  type Preferences,
} from "./notifications";

export const deviceKey = (user: string) => "pingpong:notifications:" + user;
export function desktopEnabled(user: string) {
  try {
    return localStorage.getItem(deviceKey(user)) !== "off";
  } catch {
    return false;
  }
}
const memory = new Map<string, number>();
const day = 86400000;
// 탭 사이에서도 먼저 처리한 이벤트 하나만 표시한다.
export async function claim(key: string) {
  const now = Date.now();
  if ((memory.get(key) ?? 0) > now) return false;
  memory.set(key, now + day);
  if (memory.size > 4000) memory.delete(memory.keys().next().value!);
  if (!globalThis.indexedDB) return true;
  try {
    return await new Promise<boolean>((resolve, reject) => {
      const open = indexedDB.open("pingpong-notifications", 1);
      open.onupgradeneeded = () =>
        open.result.createObjectStore("seen").createIndex("expiry", "expiry");
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result;
        const tx = db.transaction("seen", "readwrite");
        const store = tx.objectStore("seen");
        const read = store.get(key);
        let first = false;
        read.onsuccess = () => {
          first = !(read.result?.expiry > now);
          if (first) store.put({ expiry: now + day }, key);
        };
        const expired = store
          .index("expiry")
          .openCursor(IDBKeyRange.upperBound(now));
        expired.onsuccess = () => {
          const c = expired.result;
          if (c) {
            c.delete();
            c.continue();
          }
        };
        tx.oncomplete = () => resolve(first);
        tx.onabort = () => reject(tx.error);
        db.close();
      };
    });
  } catch {
    // 저장소가 막혀도 현재 탭의 중복 방지는 유지한다.
    return true;
  }
}

function focused() {
  return document.visibilityState === "visible" && document.hasFocus();
}
function viewing(channel: string) {
  return (
    focused() &&
    [
      "/screens/channel-text",
      "/screens/channel-notice",
      "/screens/dm",
    ].includes(location.pathname) &&
    new URLSearchParams(location.search).get("channel_id") === channel
  );
}

export type Popup = { title?: string; body: string; directChannel?: string };
export function listen(
  user: string,
  read: () => Preferences | undefined,
  refresh: () => Promise<Preferences>,
  toast: (popup: Popup) => void,
  nameFor: (server: string, id: string) => string | undefined,
  openDirect: (channel: string) => void,
  refreshDirect: () => void,
) {
  let stopped = false;
  let socket: WebSocket | undefined;
  let timer: number | undefined;
  let retry: number | undefined;
  let attempt = 0;
  let controller: AbortController | undefined;
  const positions = new Map<string, string>();
  const summaries = new Map<string, { total: number; mentions: number }>();
  const current = () => {
    const p = read();
    return !stopped && p?.userId === user ? p : undefined;
  };
  for (const t of current()?.targets ?? [])
    if (t.channelId && t.latestSeq) positions.set(t.channelId, t.latestSeq);

  function show({ body, title, directChannel }: Popup) {
    if (!current()) return;
    if (
      desktopEnabled(user) &&
      typeof Notification !== "undefined" &&
      Notification.permission === "granted"
    ) {
      try {
        const notification = new Notification(title ?? "PingPong", { body });
        if (directChannel)
          notification.onclick = () => {
            notification.close();
            if (!current()) return;
            window.focus();
            openDirect(directChannel);
          };
        return;
      } catch {
        /* 시스템 알림 실패 시 앱에서 안내한다. */
      }
    }
    if (focused()) toast({ title, body, directChannel });
  }
  // 중단된 페이지를 다시 조회해도 이미 선점한 글은 요약에 두 번 더하지 않는다.
  async function restore(
    channel: string,
    through: string,
    signal: AbortSignal,
  ) {
    const start = positions.get(channel);
    if (start === undefined) {
      positions.set(channel, through);
      return;
    }
    if (BigInt(through) <= BigInt(start)) return;
    // 여러 탭이 같은 범위의 글을 나눠 선점해 요약이 둘로 갈라지지 않게 한다.
    // 실시간 이벤트는 이 잠금을 기다리지 않는다.
    const run = () => restoreRange(channel, start, through, signal);
    if (!navigator.locks) return run();
    return navigator.locks.request(
      JSON.stringify(["pingpong-recovery", user, channel]),
      { signal },
      run,
    );
  }
  async function restoreRange(
    channel: string,
    start: string,
    through: string,
    signal: AbortSignal,
  ) {
    const counts = summaries.get(channel) ?? { total: 0, mentions: 0 };
    summaries.set(channel, counts);
    await recover(channel, start, through, signal, async (items) => {
      const p = current();
      if (!p || !p.targets.some((t) => t.channelId === channel)) return;
      emitMessages(user, channel, items);
      for (const item of items) {
        signal.throwIfAborted();
        const n = recoveredNotice(p, item);
        if (n && (await claim(n.key)) && n.allowed && !viewing(channel)) {
          counts.total++;
          if (n.mention) counts.mentions++;
        }
      }
    });
    signal.throwIfAborted();
    const p = current();
    if (!p) return;
    const previous = positions.get(channel);
    if (!previous || BigInt(previous) < BigInt(through))
      positions.set(channel, through);
    summaries.delete(channel);
    const target = p.targets.find((t) => t.channelId === channel);
    if (counts.total && target && !viewing(channel)) {
      const extra = counts.mentions
        ? " · 그중 내 멘션 " + counts.mentions + "개"
        : "";
      show({
        body:
          "#" +
          target.channelName +
          " · 새 메시지 " +
          counts.total +
          "개" +
          extra,
      });
    }
  }
  let sync: () => void = () => {};
  function receive(value: unknown) {
    const p = current();
    if (!p) return;
    const m = parseCreated(value);
    // 1:1 DM은 서버별 설정 대상에 포함되지 않는다. 본문은 인증된 개인 소켓에서만 받는다.
    if (m?.direct) {
      emitMessages(user, m.channelId, [m]);
      if (m.authorId === user) return;
      const skip = viewing(m.channelId) || p.mode !== "ALL";
      const body = m.roomInvite
        ? compact(m.roomInvite.roomName, 80) + " 파티에 초대했어요."
        : compact(m.text.replace(/<@[^<>\s]+>/g, "@멤버"), 100);
      void claim(JSON.stringify([user, m.channelId, m.id])).then((first) => {
        if (!first || skip || current()?.mode !== "ALL" || viewing(m.channelId))
          return;
        show({
          title: compact(m.nickname, 32) + " · 개인 메시지",
          body,
          directChannel: m.channelId,
        });
      });
      return;
    }
    if (m) {
      if (!p.targets.some((t) => t.channelId === m.channelId)) {
        sync();
        return;
      }
      emitMessages(user, m.channelId, [m]);
      const prev = positions.get(m.channelId);
      if (prev !== undefined && BigInt(m.seq) === BigInt(prev) + 1n)
        positions.set(m.channelId, m.seq);
      else if (prev === undefined || BigInt(m.seq) > BigInt(prev)) sync();
    }
    const n = notice(value, p);
    if (!n) return;
    const skip = viewing(n.channelId);
    void claim(n.key).then((first) => {
      const target = current()?.targets.find(
        (t) => t.channelId === n.channelId,
      );
      if (!first || skip || !n.allowed || !target || viewing(n.channelId))
        return;
      show(preview(n, target, (id) => nameFor(target.serverId, id)));
    });
  }

  function connect() {
    if (stopped) return;
    const ws = new WebSocket(
      (apiOrigin() || location.origin).replace(/^http/, "ws") + "/ws/me",
    );
    socket = ws;
    const abort = new AbortController();
    controller = abort;
    const signal = abort.signal;
    let ready = false;
    let running = false;
    let again = false;
    let failures = 0;
    const pending: unknown[] = [];
    function schedule(ms: number) {
      window.clearTimeout(retry);
      retry = window.setTimeout(() => void synchronize(), ms);
    }
    async function synchronize() {
      if (signal.aborted || stopped) return;
      if (running) {
        again = true;
        return;
      }
      running = true;
      try {
        const p = await refresh();
        if (signal.aborted || p.userId !== user) return;
        const active = new Set(p.targets.map((t) => t.channelId));
        for (const id of positions.keys())
          if (!active.has(id)) {
            positions.delete(id);
            summaries.delete(id);
          }
        // 서버별 알림 설정에는 DM 순번이 없다. 재연결되면 열어 둔 DM 기록을 다시 읽는다.
        if (!ready && attempt > 0) refreshDirect();
        ready = true;
        attempt = 0;
        pending.splice(0).forEach(receive);
        let failed = false;
        for (const t of p.targets) {
          if (signal.aborted) return;
          if (!t.channelId || !t.latestSeq) continue;
          try {
            await restore(t.channelId, t.latestSeq, signal);
          } catch {
            if (signal.aborted) return;
            failed = true;
          }
        }
        if (failed) throw new Error("CHAT_RECOVERY_FAILED");
        failures = 0;
      } catch {
        if (signal.aborted) return;
        if (!ready) {
          ws.close();
          return;
        }
        if (++failures === 3)
          toast({
            body: "일부 채널의 새 메시지를 불러오지 못했어요. 자동으로 다시 시도합니다.",
          });
      } finally {
        running = false;
        if (!signal.aborted && ready) {
          // 발송 실패로 마지막 한 건이 조용히 빠져도 다음 동기화에서 찾는다.
          schedule(
            again ? 100 : failures ? Math.min(60000, 5000 * failures) : 60000,
          );
          again = false;
        }
      }
    }
    ws.onmessage = ({ data }) => {
      if (typeof data !== "string" || signal.aborted) return;
      let value: unknown;
      try {
        value = JSON.parse(data);
      } catch {
        return;
      }
      if (ready) receive(value);
      else if (pending.length < 500) pending.push(value);
      else ws.close();
    };
    ws.onopen = () => {
      sync = () => schedule(120);
      void synchronize();
    };
    ws.onclose = async (event) => {
      abort.abort();
      sync = () => {};
      window.clearTimeout(retry);
      if (stopped) return;
      // 거절된 핸드셰이크는 상태 코드를 주지 않는다. HTTP 401이면 기존 로그인 만료 처리가 구독을 끝낸다.
      if (!ready || event.code === 1008) {
        try {
          if ((await refresh()).userId !== user) return;
        } catch (error) {
          if (error instanceof ApiError && error.status === 401) return;
          // 일시적인 통신 실패는 아래의 재연결로 복구한다.
        }
        if (stopped) return;
      }
      timer = window.setTimeout(
        connect,
        Math.min(60000, 2000 * 2 ** attempt++),
      );
    };
  }
  function resume() {
    if (document.visibilityState === "visible") sync();
  }
  document.addEventListener("visibilitychange", resume);
  window.addEventListener("online", resume);
  connect();
  return () => {
    stopped = true;
    document.removeEventListener("visibilitychange", resume);
    window.removeEventListener("online", resume);
    controller?.abort();
    window.clearTimeout(timer);
    window.clearTimeout(retry);
    socket?.close();
  };
}
