import {
  emitMessages,
  parseCreated,
  recover,
  parseChange,
  emitChange,
  mergeMessages,
  type ChatChange,
  type ChatMessage,
} from "../chat/messageApi";
import { dispatchActivity, refreshActivity } from "../chat/activityApi";
import { ApiError } from "../../shared/api/client";
import { apiOrigin } from "../../shared/api/session";
import { getDm, noAccess, updatedDm } from "../dm/dmApi";
import {
  allows,
  allowsDirect,
  compact,
  notice,
  noticeChannel,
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
function desktopAvailable(user: string) {
  return (
    desktopEnabled(user) &&
    typeof Notification !== "undefined" &&
    Notification.permission === "granted"
  );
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

function directPopup(m: ChatMessage, key: string, count = 1): Popup {
  return {
    title:
      compact(m.nickname, 32) + (m.group ? " · 그룹 대화" : " · 개인 메시지"),
    body:
      count > 1
        ? "새 메시지 " + count + "개"
        : m.roomInvite
          ? compact(m.roomInvite.roomName, 80) + " 파티에 초대했어요."
          : compact(
              m.text.replace(/<@[^<>\s]+>/g, "@멤버") ||
                (m.media?.gif ? "GIF" : m.media ? "스티커" : "첨부 파일"),
              100,
            ),
    directChannel: m.channelId,
    // 여러 글을 묶은 팝업에는 본문이 없어 한 글이 수정·삭제돼도 그대로 둔다.
    ...(count > 1 ? {} : { key }),
  };
}

/** 알림 설정을 읽기 전에도 바로 반영하는 이벤트. */
export type Live = {
  opened: () => void;
  // 처리한 이벤트면 true를 돌려준다.
  received: (value: unknown) => boolean;
};
export type Popup = {
  key?: string;
  title?: string;
  body: string;
  directChannel?: string;
};
export function listen(
  user: string,
  read: (purpose: "chat" | "popup") => Preferences | undefined,
  refresh: () => Promise<Preferences>,
  toast: (popup: Popup) => void,
  nameFor: (server: string, id: string) => string | undefined,
  openDirect: (channel: string) => void,
  refreshDirect: (channel?: string) => void,
  clearPreview?: (key: string) => void,
  live?: Live,
) {
  let stopped = false;
  let socket: WebSocket | undefined;
  let timer: number | undefined;
  let retry: number | undefined;
  let attempt = 0;
  let controller: AbortController | undefined;
  const positions = new Map<string, string>();
  // 알리기로 선점한 글의 ID. 복구가 중단되면 다시 읽은 기록에 남아 있는 글만 센다.
  const summaries = new Map<string, Set<string>>();
  let settingsReady = false;
  const current = (purpose: "chat" | "popup" = "chat") => {
    if (purpose === "popup" && !settingsReady) return;
    const p = read(purpose);
    return !stopped && p?.userId === user ? p : undefined;
  };
  const initial = current();
  for (const t of initial?.targets ?? [])
    if (t.channelId && t.latestSeq) positions.set(t.channelId, t.latestSeq);
  let dmsKnown = false;
  if (initial) trackDms(initial);

  function advance(channel: string, seq: string) {
    const previous = positions.get(channel);
    if (previous === undefined || BigInt(previous) < BigInt(seq))
      positions.set(channel, seq);
  }
  // 첫 목록의 글은 지난 글이므로 기준으로만 삼는다. 그 뒤 처음 보는 대화는 새로 생긴 것이라 첫 글부터 읽는다.
  function trackDms(p: Preferences) {
    for (const d of p.dms ?? []) {
      if (!d.canWrite) advance(d.channelId, d.latestSeq);
      else if (!positions.has(d.channelId))
        positions.set(d.channelId, dmsKnown ? "0" : d.latestSeq);
    }
    dmsKnown = !!p.dms;
  }

  // 삭제·수정이 생성보다 먼저 도착하거나 알림 선점 도중 발생할 수 있다.
  // 수정이면 새 글을, 삭제면 undefined를 둔다.
  const changes = new Map<string, ChatMessage | undefined>();
  const messageKey = (channelId: string, id: string) =>
    JSON.stringify([user, channelId, id]);
  function changed({ channelId, id, updated }: ChatChange) {
    if (updated?.linkPreview) return;
    const key = messageKey(channelId, id);
    const prior = changes.get(key);
    // 삭제 뒤에 늦게 온 수정으로 글을 되살리지 않는다.
    changes.set(
      key,
      changes.has(key)
        ? prior && updated && mergeMessages([prior], [updated])[0]
        : updated,
    );
    if (changes.size > 4000) changes.delete(changes.keys().next().value!);
    clearPreview?.(key);
  }
  function show({ body, title, directChannel, key }: Popup, latest = false) {
    if (!latest && key && changes.has(key)) return;
    if (!current("popup")) return;
    if (desktopAvailable(user)) {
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
    if (focused()) toast({ title, body, directChannel, key });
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
  // 다른 탭에서 시작한 설정 조회에 합류한다. 실패하면 순번과 요약을 남겨 다음 동기화에서 재시도한다.
  async function refreshForRecovery(signal: AbortSignal) {
    const settings = await refresh();
    signal.throwIfAborted();
    if (settings.userId !== user)
      throw new Error("NOTIFICATION_SETTINGS_UNAVAILABLE");
  }
  async function restoreRange(
    channel: string,
    start: string,
    through: string,
    signal: AbortSignal,
  ) {
    const chosen = summaries.get(channel) ?? new Set<string>();
    summaries.set(channel, chosen);
    const counts = { total: 0, mentions: 0 };
    let last: ChatMessage | undefined;
    await recover(channel, start, through, signal, async (items) => {
      const p = current();
      if (!p) return;
      const listed = [...p.targets, ...(p.dms ?? [])];
      if (!listed.some((t) => t.channelId === channel)) return;
      emitMessages(user, channel, items);
      for (const item of items) {
        if (item.notice) continue;
        signal.throwIfAborted();
        if (!current("popup")) await refreshForRecovery(signal);
        const latest = current("popup");
        if (!latest) throw new Error("NOTIFICATION_SETTINGS_UNAVAILABLE");
        const n = recoveredNotice(latest, item);
        if (!n) continue;
        if (!chosen.has(item.id)) {
          if (!canDisplay()) continue;
          if (!(await claim(n.key)) || !n.allowed || viewing(channel)) continue;
          chosen.add(item.id);
        }
        counts.total++;
        last = item;
        if (n.mention) counts.mentions++;
      }
    });
    signal.throwIfAborted();
    // 마지막 메시지 선점 중에도 설정이 바뀔 수 있다.
    if (!current("popup")) await refreshForRecovery(signal);
    const p = current("popup");
    if (!p) throw new Error("NOTIFICATION_SETTINGS_UNAVAILABLE");
    advance(channel, through);
    summaries.delete(channel);
    if (!last || viewing(channel)) return;
    if (allowsDirect(p, channel)) {
      // 기록을 읽은 뒤 삭제됐으면 알리지 않고, 수정됐으면 새 본문으로 알린다.
      const key = messageKey(channel, last.id);
      const updated = changes.get(key);
      if (updated) last = mergeMessages([last], [updated])[0];
      else if (changes.has(key) && counts.total === 1) return;
      show(directPopup(last, key, counts.total), true);
      return;
    }
    const target = p.targets.find((t) => t.channelId === channel);
    if (!target) return;
    // 이전 페이지 복구 후 재시도하는 동안 무음으로 바뀔 수 있다.
    const mentions = allows(p, target, true) ? counts.mentions : 0;
    const ordinary = allows(p, target, false)
      ? counts.total - counts.mentions
      : 0;
    const total = ordinary + mentions;
    if (!total) return;
    const extra = mentions ? " · 그중 내 멘션 " + mentions + "개" : "";
    show({
      body: "#" + target.channelName + " · 새 메시지 " + total + "개" + extra,
    });
  }
  // 표시할 수 없는 탭은 다른 탭의 실시간 알림과 복구 요약을 선점하지 않는다.
  function canDisplay() {
    return focused() || desktopAvailable(user);
  }
  let sync: () => void = () => {};
  type Pending = { value: unknown; chatDelivered?: boolean };
  const waiting: Pending[] = [];
  const limit = 500;
  const groupChanges = new Map<string, number>();
  // 기다리는 동안 나간 그룹의 글은 알리지 않는다. 알림 설정에는 참여 여부가 없어 그 대화를 조회한다.
  async function inGroup(
    channel: string,
    signal: AbortSignal,
    retry = true,
  ): Promise<boolean> {
    const before = groupChanges.get(channel);
    try {
      await getDm(channel, signal);
    } catch (error) {
      // 끝내 확인하지 못하면 나갔을 수 있어 알리지 않는다. 글은 대화와 목록에서 볼 수 있다.
      if (!retry || signal.aborted || noAccess(error)) return false;
      return inGroup(channel, signal, false);
    }
    // 응답을 기다리는 사이에 나갔을 수도 있다.
    return (
      groupChanges.get(channel) === before || inGroup(channel, signal, retry)
    );
  }
  function receive(
    { value, chatDelivered }: Pending,
    rechecked = false,
    joined?: (channel: string) => Promise<boolean>,
  ) {
    const p = current();
    if (!p) return;
    const change = parseChange(value);
    if (change) {
      changed(change);
      emitChange(user, change);
      return;
    }
    if (dispatchActivity(user, value)) return;
    const m = parseCreated(value);
    const channel = m?.channelId ?? noticeChannel(value);
    if (!channel) return;
    if (!m?.direct && !p.targets.some((t) => t.channelId === channel)) {
      // 새 채널은 수신 후 시작한 조회에서 접근이 확인된 경우에만 전달한다.
      if (!rechecked && !chatDelivered && waiting.length < limit) {
        waiting.push({ value });
        if (waiting.length === 1) sync();
      }
      return;
    }
    if (m && !chatDelivered) {
      emitMessages(user, channel, [m]);
      // 처음 보는 DM이 첫 글부터 오지 않았으면 앞의 글을 놓친 것이다. 기준을 남기지 않아 다음 동기화가 처음부터 읽게 한다.
      const prev = positions.get(channel) ?? (m.direct ? "0" : undefined);
      if (prev === undefined || BigInt(m.seq) === BigInt(prev) + 1n)
        positions.set(channel, m.seq);
      else if (BigInt(m.seq) > BigInt(prev) && positions.has(channel)) sync();
      if (m.notice || (m.authorId === user && m.direct)) return;
    }
    if (!canDisplay()) return;
    const verified = current("popup");
    if (!verified) {
      // 채팅은 계속 전달하고, 재조회 후에는 알림만 새 정책으로 판정한다.
      if (waiting.length < limit && !viewing(channel)) {
        waiting.push({ value, chatDelivered: true });
        if (waiting.length === 1 && settingsReady) sync();
      }
      return;
    }
    if (m?.group && joined) {
      // 확인하는 사이 설정도 바뀔 수 있어 방금 받은 글처럼 다시 판정한다.
      void joined(channel).then(
        (yes) => yes && receive({ value, chatDelivered: true }),
      );
      return;
    }
    notify(value, m, verified);
  }
  function notify(
    value: unknown,
    m: ReturnType<typeof parseCreated>,
    p: Preferences,
  ) {
    // DM은 서버별 설정 대상에 포함되지 않는다. 본문은 인증된 개인 소켓에서만 받는다.
    if (m?.direct) {
      const silent = (settings?: Preferences) =>
        settings?.mode !== "ALL" ||
        settings.mutedDms.includes(m.channelId) ||
        viewing(m.channelId);
      const skip = silent(p);
      void claim(JSON.stringify([user, m.channelId, m.id])).then((first) => {
        if (!first || skip || silent(current("popup"))) return;
        show(directPopup(m, messageKey(m.channelId, m.id)));
      });
      return;
    }
    const n = notice(value, p);
    if (!n) return;
    const skip = viewing(n.channelId);
    void claim(n.key).then((first) => {
      const latest = current("popup");
      if (!first || skip || !n.allowed || !latest || viewing(n.channelId))
        return;
      if (latest !== p && !notice(value, latest)?.allowed) return;
      const target = latest.targets.find((t) => t.channelId === n.channelId);
      if (!target) return;
      show({
        ...preview(n, target, (id) => nameFor(target.serverId, id)),
        key: n.key,
      });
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
        const beforeRefresh = waiting.length;
        settingsReady = false;
        const p = await refresh();
        if (signal.aborted) return;
        if (p.userId !== user) {
          waiting.length = 0;
          return;
        }
        settingsReady = true;
        // DM을 뒤에 둬 앱 안 팝업 한 칸에 채널 요약보다 DM이 남게 한다.
        const listed = [...p.targets, ...(p.dms ?? [])];
        const active = new Set(listed.map((t) => t.channelId));
        for (const id of positions.keys())
          if (!active.has(id)) {
            positions.delete(id);
            summaries.delete(id);
          }
        trackDms(p);
        if (!ready) {
          // 이전 글의 수정·삭제는 새 글 순번에 나타나지 않아 열린 채널과 DM을 다시 읽는다.
          if (attempt > 0) emitChange(user);
          // 처음 받은 DM 순번은 기준으로만 삼는다. 연결되기 전에 놓친 글이 없게 DM을 다시 읽는다.
          else refreshDirect();
        }
        ready = true;
        attempt = 0;
        const checks = new Map<string, Promise<boolean>>();
        const joined = (channel: string) => {
          const check = checks.get(channel) ?? inGroup(channel, signal);
          checks.set(channel, check);
          return check;
        };
        // 조회 중 도착한 새 채널은 이번 응답에 빠질 수 있어 한 번 더 확인한다.
        waiting
          .splice(0)
          .forEach((item, index) =>
            receive(item, index < beforeRefresh, joined),
          );
        let failed = false;
        for (const t of listed) {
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
      if (live?.received(value)) return;
      // 내용 없이 번호만 온다. 권한은 다시 조회할 때 확인한다.
      const dm = updatedDm(value);
      if (dm) {
        groupChanges.set(dm, (groupChanges.get(dm) ?? 0) + 1);
        refreshDirect(dm);
      } else if (ready) receive({ value });
      else if (waiting.length < limit) waiting.push({ value });
      else ws.close();
    };
    ws.onopen = () => {
      refreshActivity(user);
      live?.opened();
      sync = () => {
        if (running) again = true;
        else schedule(120);
      };
      void synchronize();
    };
    ws.onclose = async (event) => {
      abort.abort();
      settingsReady = false;
      // 같은 계정의 채널 수신 순번과 함께 보류 알림도 유지한다.
      // 재접속 후 최신 설정과 채널 접근 권한으로 다시 판정하며 이미 전달한 채팅은 반복하지 않는다.
      // DM은 보류를 비우고 순번을 그 글 앞으로 되돌린다. 재접속 후 목록에 있는 대화만 놓친 글로 다시 읽는다.
      for (let i = waiting.length - 1; i >= 0; i--) {
        // 수정·삭제는 다음 연결의 최신 이력으로 복구한다. 이전 연결의 변경은
        // 채팅에 다시 전달하지 않되 보류된 알림의 옛 본문은 계속 숨긴다.
        const change = parseChange(waiting[i].value);
        if (change) changed(change);
        const m = parseCreated(waiting[i].value);
        if (m?.direct) {
          const prev = positions.get(m.channelId);
          if (prev !== undefined && BigInt(prev) >= BigInt(m.seq))
            positions.set(m.channelId, String(BigInt(m.seq) - 1n));
        }
        if (change || m?.direct) waiting.splice(i, 1);
      }
      sync = () => {};
      window.clearTimeout(retry);
      if (stopped) return;
      // 거절된 핸드셰이크는 상태 코드를 주지 않는다. HTTP 401이면 기존 로그인 만료 처리가 구독을 끝낸다.
      if (!ready || event.code === 1008) {
        try {
          if ((await refresh()).userId !== user) {
            waiting.length = 0;
            return;
          }
        } catch (error) {
          if (error instanceof ApiError && error.status === 401) {
            waiting.length = 0;
            return;
          }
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
    waiting.length = 0;
    document.removeEventListener("visibilitychange", resume);
    window.removeEventListener("online", resume);
    controller?.abort();
    window.clearTimeout(timer);
    window.clearTimeout(retry);
    socket?.close();
  };
}
