import { afterEach, expect, test, vi } from "vitest";
import reaction from "../../../../contracts/websocket/reaction.updated.json";
import pin from "../../../../contracts/websocket/pin.updated.json";
import pins from "../../../../contracts/chat/pins.response.json";
import participants from "../../../../contracts/chat/reaction-people.response.json";
import {
  applyCounts,
  dispatchActivity,
  getPins,
  people,
  watchActivity,
} from "./activityApi";
import { message } from "./messageApi";

afterEach(() => vi.unstubAllGlobals());

test("다른 사람의 집계 변경은 내 선택을 유지하고 과거 이벤트는 무시한다", () => {
  const original = message.parse(pins.items[0]);
  const next = applyCounts(original, {
    ...reaction.data,
    emoji: "👍",
    version: 2,
    mine: undefined,
    count: 2,
    counts: [{ emoji: "👍", count: 2 }],
  });
  expect(next.reactions).toEqual([{ emoji: "👍", mine: true, count: 2 }]);
  expect(
    applyCounts(next, {
      ...reaction.data,
      emoji: "👍",
      counts: [{ emoji: "👍", count: 1 }],
    }),
  ).toBe(next);
});

test("원문과 채널이 일치하는 고정 알림만 전달한다", () => {
  const receive = vi.fn();
  const stop = watchActivity(receive);
  try {
    expect(dispatchActivity("u_a", pin)).toBe(true);
    expect(
      dispatchActivity("u_a", {
        ...pin,
        data: { ...pin.data, channel_id: "other" },
      }),
    ).toBe(false);
    expect(
      dispatchActivity("u_a", {
        ...pin,
        data: { ...pin.data, message_id: "other" },
      }),
    ).toBe(false);
    expect(dispatchActivity("u_a", reaction)).toBe(true);
    expect(receive).toHaveBeenCalledTimes(2);
  } finally {
    stop();
  }
});
test("고정 목록과 반응 참여자를 계약 형식으로 읽는다", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValueOnce(Response.json(pins))
      .mockResolvedValueOnce(Response.json(participants)),
  );
  const result = await getPins("c_41");
  expect(result.canPin).toBe(true);
  const list = await people(
    result.items[0],
    "👍",
    20,
    "0",
    new AbortController().signal,
  );
  expect(list.items[0]).toEqual({
    userId: "u_a",
    nickname: "해솔",
    cursor: "1",
  });
});
