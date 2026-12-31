import { afterEach, expect, test, vi } from "vitest";
import prefs from "../../../../contracts/account/notification-settings.response.json";
import created from "../../../../contracts/websocket/message.created.json";
import direct from "../../../../contracts/websocket/direct-message.created.json";
import mentioned from "../../../../contracts/websocket/mention.created.json";
import { subscribeMessages } from "../chat/messageApi";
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
  const socket = { onopen: vi.fn(), onmessage: vi.fn(), close: vi.fn() };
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
  cleanups.push(subscribeMessages(chat));
  cleanups.push(
    listen(user, () => settings, refresh, popup, vi.fn(), vi.fn(), vi.fn()),
  );
  const send = (event: unknown) =>
    socket.onmessage({ data: JSON.stringify(event) });
  socket.onopen();
  await vi.advanceTimersByTimeAsync(0);
  return { settings, target, refresh, popup, chat, focus, send };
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
