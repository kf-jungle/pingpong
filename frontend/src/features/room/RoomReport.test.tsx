// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, test, vi } from "vitest";
import type { RoomSession } from "./roomApi";
import { RoomReport } from "./RoomReport";

const playback = {
  measured_count: 34,
  first_sound_p50_ms: 980,
  first_sound_p95_ms: 1420,
  first_sound_p95_confirmed: true,
  completed_count: 12,
  completed_p50_ms: 2310,
  completed_p95_ms: 3900,
  completed_p95_confirmed: false,
  not_played: 1,
  unreported: 0,
  clock_unsynced: 0,
  unmatched: 2,
  speech_end_unknown: 0,
  forced_end: 0,
};
const direction = { source_lang: "ko", target_lang: "en", playback };

function open(...replies: [status: number, body: unknown][]) {
  const fetch = vi.fn<typeof globalThis.fetch>();
  for (const [status, body] of replies)
    fetch.mockResolvedValueOnce(Response.json(body, { status }));
  vi.stubGlobal("fetch", fetch);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RoomReport
        session={{ roomId: "r_1", roomToken: "room-token" } as RoomSession}
      />
    </QueryClientProvider>,
  );
  return fetch;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test("방향마다 첫 소리와 끝까지 걸린 시간을 보여 주고, 재지 못한 말은 이유별로 센다", async () => {
  const fetch = open([200, { directions: [direction] }]);
  const table = within(
    await screen.findByRole("table", { name: "한국어 → English" }),
  );
  expect(table.getAllByRole("row").map((row) => row.textContent)).toEqual([
    "보통느린 5%",
    "첫 소리가 들리기까지0.98초1.42초",
    // 표본이 모자란 값은 서버가 보내도 확정된 것처럼 보이지 않는다.
    "끝까지 들리기까지2.31초아직 몰라요",
  ]);
  expect(screen.getByText(/첫 소리는 34번, 끝은 12번/)).toBeDefined();
  expect(
    screen.getAllByRole("listitem").map((item) => item.textContent),
  ).toEqual([
    "소리가 나지 않았어요 · 1번",
    "앞말과 이어져 구분하지 못했어요 · 2번",
    "첫 소리만 재고 끝난 때는 알 수 없었어요 · 22번",
  ]);
  const [path, init] = fetch.mock.calls[0];
  expect(path).toBe("/api/v1/rooms/r_1/metrics");
  expect(new Headers(init?.headers).get("Authorization")).toBe(
    "Bearer room-token",
  );
});

test.each([
  ["통역한 말이 없으면", [], "아직 통역한 말이 없어요."],
  [
    "기기의 기록이 없거나 이전 서버면",
    [{ source_lang: "ko", target_lang: "en" }],
    "한국어 → English · 아직 기기에서 잰 기록이 없어요.",
  ],
])("%s 0초 대신 안내를 보여 준다", async (_, directions, message) => {
  open([200, { directions }]);
  expect(await screen.findByText(message)).toBeDefined();
  expect(screen.queryByText(/0\.00초/)).toBeNull();
});

test("불러오지 못하면 알리고, 새로 고치면 다시 불러온다", async () => {
  const fetch = open(
    [503, { code: "SERVICE_UNAVAILABLE" }],
    [200, { directions: [direction] }],
  );
  expect((await screen.findByRole("alert")).textContent).toBe(
    "통역 시간을 불러오지 못했어요.",
  );
  fireEvent.click(screen.getByRole("button", { name: "새로 고침" }));
  expect(await screen.findByRole("table")).toBeDefined();
  expect(screen.queryByRole("alert")).toBeNull();
  expect(fetch).toHaveBeenCalledTimes(2);
});
