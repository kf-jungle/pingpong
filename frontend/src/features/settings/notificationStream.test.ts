import { afterEach, expect, test, vi } from "vitest";
import prefs from "../../../../contracts/account/notification-settings.response.json";
import deleted from "../../../../contracts/websocket/message.deleted.json";
import edited from "../../../../contracts/websocket/message.updated.json";
import created from "../../../../contracts/websocket/message.created.json";
import direct from "../../../../contracts/websocket/direct-message.created.json";
import group from "../../../../contracts/websocket/group-message.created.json";
import updated from "../../../../contracts/websocket/dm.updated.json";
import mentioned from "../../../../contracts/websocket/mention.created.json";
import { onChange, subscribeMessages } from "../chat/messageApi";
import { settingsSchema } from "./notifications";
import { deviceKey, listen } from "./notificationStream";

const cleanups: (() => void)[] = [];
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  localStorage.clear();
});

async function openStream(user: string, newChannel = false) {
  vi.useFakeTimers();
  const socket = {
    onopen: vi.fn(),
    onmessage: vi.fn(),
    onclose: vi.fn(),
    close: vi.fn(),
  };
  vi.stubGlobal(
    "WebSocket",
    class {
      constructor() {
        return socket;
      }
    },
  );
  localStorage.setItem(deviceKey(user), "off");
  const focus = vi.spyOn(document, "hasFocus").mockReturnValue(true);
  const settings = settingsSchema.parse({ ...prefs, user_id: user });
  const target = settings.targets[1];
  target.latestSeq = "0";
  if (newChannel) settings.targets.splice(1, 1);
  const refresh = vi.fn(async () => settings);
  const popup = vi.fn();
  const chat = vi.fn();
  const refreshDirect = vi.fn();
  cleanups.push(subscribeMessages(chat));
  const readable = { popup: true };
  const stop = listen(
    user,
    (purpose) =>
      purpose === "popup" && !readable.popup ? undefined : settings,
    refresh,
    popup,
    vi.fn(),
    vi.fn(),
    refreshDirect,
  );
  cleanups.push(stop);
  const send = (event: unknown) =>
    socket.onmessage({ data: JSON.stringify(event) });
  socket.onopen();
  await vi.advanceTimersByTimeAsync(0);
  return {
    readable,
    settings,
    target,
    refresh,
    popup,
    chat,
    refreshDirect,
    focus,
    send,
    socket,
    stop,
  };
}

test("데스크톱 알림을 끄면 먼저 받은 백그라운드 탭은 채널과 DM의 중복 키를 선점하지 않는다", async () => {
  const { focus, send, popup } = await openStream("tabs");
  focus.mockReturnValue(false);
  send(created);
  send(direct);
  await vi.advanceTimersByTimeAsync(0);
  expect(popup).not.toHaveBeenCalled();

  focus.mockReturnValue(true);
  send(created);
  send(direct);
  send(created);
  send(direct);
  await vi.advanceTimersByTimeAsync(0);
  expect(popup).toHaveBeenCalledTimes(2);
  expect(popup).toHaveBeenCalledWith(
    expect.objectContaining({ directChannel: "dm_41" }),
  );
});

test("설정 재조회 실패 중에는 채팅만 전달하고 재시도에 성공하면 새 무음 설정을 적용한다", async () => {
  const { settings, refresh, send, chat, popup } = await openStream("retry");
  refresh.mockRejectedValueOnce(new Error("UNAVAILABLE"));
  window.dispatchEvent(new Event("online"));
  await vi.advanceTimersByTimeAsync(150);
  expect(refresh).toHaveBeenCalledTimes(2);
  send(created);
  send(mentioned);
  send(direct);
  await vi.advanceTimersByTimeAsync(0);
  expect(chat).toHaveBeenCalledTimes(2);
  expect(popup).not.toHaveBeenCalled();

  settings.mode = "MUTE";
  await vi.advanceTimersByTimeAsync(5000);
  expect(refresh).toHaveBeenCalledTimes(3);
  expect(popup).not.toHaveBeenCalled();
  expect(chat).toHaveBeenCalledTimes(2);
  settings.mode = "ALL";
  send({
    ...direct,
    data: {
      ...direct.data,
      message: { ...direct.data.message, message_id: "next" },
    },
  });
  await vi.advanceTimersByTimeAsync(0);
  expect(popup).toHaveBeenCalledTimes(1);
});

test("설정 목록보다 먼저 온 신규 채널의 첫 메시지는 권한 확인 후 한 번만 알린다", async () => {
  const { settings, target, refresh, send, chat, popup } = await openStream(
    "new",
    true,
  );
  send(created);
  send(mentioned);
  expect(chat).not.toHaveBeenCalled();
  expect(popup).not.toHaveBeenCalled();
  target.latestSeq = "1";
  settings.targets.push(target);
  await vi.advanceTimersByTimeAsync(300);
  expect(refresh).toHaveBeenCalledTimes(2);
  expect(chat).toHaveBeenCalledTimes(1);
  expect(popup).toHaveBeenCalledTimes(1);
  expect(popup).toHaveBeenCalledWith(
    expect.objectContaining({ title: "해솔 · 테스트 서버 #일반" }),
  );
  send(created);
  await vi.advanceTimersByTimeAsync(0);
  expect(popup).toHaveBeenCalledTimes(1);
});

test("새 설정에도 채널이 없으면 알림과 채팅을 버리고 조회를 반복하지 않는다", async () => {
  const { refresh, send, chat, popup } = await openStream("removed", true);
  send(created);
  await vi.advanceTimersByTimeAsync(1000);
  expect(refresh).toHaveBeenCalledTimes(2);
  expect(chat).not.toHaveBeenCalled();
  expect(popup).not.toHaveBeenCalled();
});

test("설정 조회 성공 후 허용된 메시지만 다시 판정하고 채팅은 중복 전달하지 않는다", async () => {
  const { settings, refresh, send, chat, popup } = await openStream("resume");
  refresh.mockRejectedValueOnce(new Error("UNAVAILABLE"));
  window.dispatchEvent(new Event("online"));
  await vi.advanceTimersByTimeAsync(150);
  send(created);
  send(direct);
  await vi.advanceTimersByTimeAsync(0);
  expect(popup).not.toHaveBeenCalled();
  settings.targets[1].mode = "MUTE";
  await vi.advanceTimersByTimeAsync(5000);
  expect(chat).toHaveBeenCalledTimes(2);
  expect(popup).toHaveBeenCalledTimes(1);
  expect(popup).toHaveBeenCalledWith(
    expect.objectContaining({ directChannel: "dm_41" }),
  );
});

test("복구 도중 무음으로 바꾸면 재시도 전 집계한 메시지도 요약에서 제외한다", async () => {
  const { settings, target, popup } = await openStream("partial");
  const first = {
    items: [created.data.message],
    through: "2",
    next_before: null,
    next_after: "1",
  };
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json(first))
    .mockRejectedValueOnce(new Error("UNAVAILABLE"))
    .mockResolvedValueOnce(Response.json(first))
    .mockResolvedValueOnce(
      Response.json({ ...first, items: [], next_after: null }),
    );
  vi.stubGlobal("fetch", fetch);
  target.latestSeq = "2";
  window.dispatchEvent(new Event("online"));
  await vi.advanceTimersByTimeAsync(150);
  expect(fetch).toHaveBeenCalledTimes(2);
  settings.mode = "MUTE";
  await vi.advanceTimersByTimeAsync(5000);
  expect(fetch).toHaveBeenCalledTimes(4);
  expect(popup).not.toHaveBeenCalled();
});

test.each(["ALL", "MUTE", "REVOKED"] as const)(
  "설정 재조회 중 연결이 끊겨도 같은 계정의 보류 알림은 재연결 설정 %s에 따라 한 번만 판정한다",
  async (mode) => {
    const { settings, target, refresh, send, popup, chat, socket } =
      await openStream("reconnect-" + mode);
    let finish!: (value: typeof settings) => void;
    refresh.mockImplementationOnce(
      () =>
        new Promise<typeof settings>((resolve) => {
          finish = resolve;
        }),
    );
    window.dispatchEvent(new Event("online"));
    await vi.advanceTimersByTimeAsync(150);
    expect(refresh).toHaveBeenCalledTimes(2);
    send(created);
    await vi.advanceTimersByTimeAsync(0);
    expect(chat).toHaveBeenCalledTimes(1);
    expect(popup).not.toHaveBeenCalled();
    // 메시지는 이미 서버 순번 1에 도달했으며 설정 조회 응답보다 먼저 소켓이 종료된다.
    target.latestSeq = "1";
    await socket.onclose({ code: 1006 });
    if (mode === "REVOKED") settings.targets.splice(1, 1);
    else settings.mode = mode;
    await vi.advanceTimersByTimeAsync(2000);
    socket.onopen();
    await vi.advanceTimersByTimeAsync(0);
    expect(refresh).toHaveBeenCalledTimes(3);
    // 종료된 소켓의 늦은 응답이 새로운 연결의 판단을 바꾸지 않는다.
    finish(settings);
    await vi.advanceTimersByTimeAsync(0);
    expect(chat).toHaveBeenCalledTimes(1);
    expect(popup).toHaveBeenCalledTimes(mode === "ALL" ? 1 : 0);
    if (mode === "ALL")
      expect(popup).toHaveBeenCalledWith(
        expect.objectContaining({ title: "해솔 · 테스트 서버 #일반" }),
      );
    if (mode !== "REVOKED") {
      send(created);
      await vi.advanceTimersByTimeAsync(0);
      expect(popup).toHaveBeenCalledTimes(mode === "ALL" ? 1 : 0);
    }
  },
);

test("재접속은 기존 계정의 서버 채널 보류만 복구하고 DM 또는 종료한 구독은 재생하지 않는다", async () => {
  const { settings, target, refresh, send, popup, socket, stop } =
    await openStream("reconnect-dm");
  refresh.mockRejectedValueOnce(new Error("UNAVAILABLE"));
  window.dispatchEvent(new Event("online"));
  await vi.advanceTimersByTimeAsync(150);
  send(created);
  send(direct);
  expect(popup).not.toHaveBeenCalled();
  target.latestSeq = "1";
  await socket.onclose({ code: 1006 });
  await vi.advanceTimersByTimeAsync(2000);
  socket.onopen();
  await vi.advanceTimersByTimeAsync(0);
  expect(popup).toHaveBeenCalledTimes(1);
  expect(popup).toHaveBeenCalledWith(
    expect.objectContaining({ title: "해솔 · 테스트 서버 #일반" }),
  );

  // 로그아웃으로 구독이 끝나면 같은 회원으로 다시 로그인하더라도 이전 보류를 옮기지 않는다.
  refresh.mockRejectedValueOnce(new Error("UNAVAILABLE"));
  window.dispatchEvent(new Event("online"));
  await vi.advanceTimersByTimeAsync(150);
  send({
    ...created,
    data: {
      message: { ...created.data.message, message_id: "m2", channel_seq: "2" },
    },
  });
  stop();
  settings.targets[1].latestSeq = "2";
  await vi.advanceTimersByTimeAsync(10000);
  expect(popup).toHaveBeenCalledTimes(1);
});

test.each(["ALL", "MUTE"] as const)(
  "재접속 복구 중 다른 탭이 설정을 갱신하면 최신 %s 설정으로 한 번만 판정한다",
  async (mode) => {
    const { readable, settings, target, refresh, popup, socket, chat } =
      await openStream("restore-tab");
    settings.mode = "ALL";
    await socket.onclose({ code: 1006 });
    await vi.advanceTimersByTimeAsync(2000);
    target.latestSeq = "1";
    let finish!: (response: Response) => void;
    const page = new Promise<Response>((resolve) => {
      finish = resolve;
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(() => page),
    );
    socket.onopen();
    await vi.advanceTimersByTimeAsync(0);
    readable.popup = false;
    let updated!: () => void;
    const pending = new Promise<void>((resolve) => {
      updated = resolve;
    });
    refresh.mockImplementationOnce(async () => {
      await pending;
      return settings;
    });
    finish(
      Response.json({
        items: [created.data.message],
        through: "1",
        next_before: null,
        next_after: null,
      }),
    );
    await vi.advanceTimersByTimeAsync(0);
    expect(chat).toHaveBeenCalledTimes(1);
    expect(popup).not.toHaveBeenCalled();
    settings.mode = mode;
    readable.popup = true;
    updated();
    await vi.advanceTimersByTimeAsync(0);
    expect(popup).toHaveBeenCalledTimes(mode === "ALL" ? 1 : 0);
    window.dispatchEvent(new Event("online"));
    await vi.advanceTimersByTimeAsync(150);
    expect(chat).toHaveBeenCalledTimes(1);
    expect(popup).toHaveBeenCalledTimes(mode === "ALL" ? 1 : 0);
  },
);

test("알림을 끈 대화는 팝업만 생략하고 목록과 대화에는 전달한다", async () => {
  const { settings, popup, chat, send } = await openStream("member-dm-muted");
  settings.mutedDms = ["group_41"];
  send(group);
  await vi.advanceTimersByTimeAsync(0);
  expect(chat).toHaveBeenCalledTimes(1);
  expect(popup).not.toHaveBeenCalled();

  // 끄지 않은 대화의 알림은 그대로 오고, 다시 켜면 다음 글부터 알린다.
  send(direct);
  settings.mutedDms = [];
  send({
    ...group,
    data: {
      ...group.data,
      message: { ...group.data.message, message_id: "next" },
    },
  });
  await vi.advanceTimersByTimeAsync(0);
  expect(popup.mock.calls.map(([value]) => value)).toEqual([
    expect.objectContaining({ directChannel: "dm_41" }),
    {
      title: "해솔 · 그룹 대화",
      body: "넷이서 시작할까요?",
      directChannel: "group_41",
      key: JSON.stringify(["member-dm-muted", "group_41", "next"]),
    },
  ]);
});

test("연결되면 모든 DM을, 변경 알림을 받으면 그 대화를 다시 조회하게 한다", async () => {
  const { refreshDirect, popup, chat, send } =
    await openStream("member-dm-updated");
  expect(refreshDirect.mock.calls).toEqual([[]]);
  send(updated);
  expect(refreshDirect).toHaveBeenLastCalledWith("c_9");
  send({ type: "dm.updated", data: {} });
  await vi.advanceTimersByTimeAsync(0);
  expect(refreshDirect).toHaveBeenCalledTimes(2);
  expect(chat).not.toHaveBeenCalled();
  expect(popup).not.toHaveBeenCalled();
});

test("삭제·수정이 먼저 오면 뒤늦은 본문과 멘션 알림을 표시하지 않는다", async () => {
  const { send, popup } = await openStream("change-first");
  send(edited);
  send(created);
  send(deleted);
  send(mentioned);
  await vi.advanceTimersByTimeAsync(0);
  expect(popup).not.toHaveBeenCalled();
});

test("이전 소켓에서 대기한 수정·삭제는 재접속 후 다시 전달하지 않는다", async () => {
  const { settings, refresh, send, socket } = await openStream("stale-changes");
  const changes = vi.fn();
  cleanups.push(onChange(changes));
  await socket.onclose({ code: 1006 });
  await vi.advanceTimersByTimeAsync(2000);
  let finish!: (value: typeof settings) => void;
  refresh.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  socket.onopen();
  await vi.advanceTimersByTimeAsync(0);
  send(edited);
  send(deleted);
  expect(changes).not.toHaveBeenCalled();
  await socket.onclose({ code: 1006 });
  await vi.advanceTimersByTimeAsync(4000);
  socket.onopen();
  await vi.advanceTimersByTimeAsync(0);
  finish(settings);
  await vi.advanceTimersByTimeAsync(0);
  expect(changes.mock.calls).toEqual([["stale-changes", undefined]]);
  send(deleted);
  expect(changes).toHaveBeenLastCalledWith("stale-changes", {
    channelId: "c_41",
    id: "m_41",
  });
});
