import { readFileSync } from "node:fs";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, expect, test, vi } from "vitest";
import { setGuest, setMember } from "../account/account";
import { useChatTarget } from "../workspace/serverRooms";
import { ChannelChat } from "./ChannelChat";

function Chat({ direct }: { direct: boolean }) {
  const nav = useChatTarget(direct ? "dm" : "channel-text", null);
  return <ChannelChat nav={nav} mentionsOnly={false} showAll={() => {}} />;
}

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

async function openChat(direct = false, grant = true, duration = 5000) {
  vi.useFakeTimers();
  setMember({
    userId: "u_3",
    nickname: "구름",
    tag: "0003",
    email: null,
    hasPassword: false,
    speakLang: null,
    listenLang: null,
    aiProcessing: null,
  });
  const roster = JSON.parse(
    readFileSync("../contracts/member/list.response.json", "utf8"),
  );
  const until = Date.now() + 5000;
  roster.members[2].timeout_until = new Date(
    Date.now() + duration,
  ).toISOString();
  const settings = vi.fn(() =>
    Response.json({
      user_id: "u_3",
      mode: "ALL",
      mentions: true,
      allow_mentions_when_muted: false,
      targets: [
        {
          server_id: "s_1",
          server_name: "연습 서버",
          channel_id: "c_1",
          channel_name: "일반",
          can_write: grant && Date.now() >= until,
        },
      ],
    }),
  );
  const message = JSON.parse(
    readFileSync("../contracts/chat/pins.response.json", "utf8"),
  ).items[0];
  vi.stubGlobal("fetch", async (path: string) => {
    if (path.endsWith("/notification-settings")) return settings();
    if (path.endsWith("/members")) {
      if (Date.now() >= until) roster.members[2].timeout_until = null;
      return Response.json(roster);
    }
    if (path.endsWith("/pins"))
      return Response.json({
        items: [],
        can_react: direct || Date.now() >= until,
        can_pin: false,
        can_unpin: false,
      });
    if (path.endsWith("/messages"))
      return Response.json({
        items: [{ ...message, channel_id: "c_1", pinned: false }],
        direct_can_write: true,
        next_before: null,
        next_after: null,
        through: "1",
      });
    throw new Error(path);
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={["/?channel_id=c_1"]}>
        <Chat direct={direct} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  await advance(25);
  await advance(25);
  return settings;
}

afterEach(() => {
  cleanup();
  setGuest();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

test("타임아웃 종료 시 서버에 권한을 다시 확인한 뒤에만 작성창을 복원한다", async () => {
  const settings = await openChat();
  expect(screen.getByText("읽기 전용 채널입니다.")).toBeTruthy();
  const initial = settings.mock.calls.length;
  await advance(4950);
  expect(screen.queryByRole("textbox")).toBeNull();
  await advance(500);
  await advance(25);
  expect(settings.mock.calls.length).toBeGreaterThan(initial);
  expect(screen.getByRole("textbox")).toBeTruthy();
});

test("개인 대화는 서버 타임아웃 권한을 주기적으로 조회하지 않는다", async () => {
  const settings = await openChat(true);
  expect(screen.getByRole("textbox")).toBeTruthy();
  const initial = settings.mock.calls.length;
  await advance(61000);
  expect(settings).toHaveBeenCalledTimes(initial);
});

test("기간이 지났어도 채널 권한이 쓰기 거부이면 읽기 전용을 유지한다", async () => {
  const settings = await openChat(false, false);
  const initial = settings.mock.calls.length;
  const reaction = () =>
    screen.getByRole<HTMLButtonElement>("button", { name: /👍 1/ });
  expect(reaction().disabled).toBe(true);
  await advance(5500);
  await advance(25);
  expect(reaction().disabled).toBe(false);
  await advance(25);
  expect(settings.mock.calls.length).toBeGreaterThan(initial);
  expect(screen.getByText("읽기 전용 채널입니다.")).toBeTruthy();
  expect(screen.queryByRole("textbox")).toBeNull();
});

test("읽기 전용 공지에서도 예정 시각 전 타임아웃 해제를 반영한다", async () => {
  await openChat(false, false, 600_000);
  const reaction = () =>
    screen.getByRole<HTMLButtonElement>("button", { name: /👍 1/ });
  expect(reaction().disabled).toBe(true);
  await advance(30_000);
  await advance(50);
  expect(reaction().disabled).toBe(false);
  expect(screen.queryByRole("textbox")).toBeNull();
});
