import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, expect, test, vi } from "vitest";
import edited from "../../../../contracts/websocket/message.updated.json";
import { setGuest, setMember } from "../account/account";
import type { Navigation } from "../workspace/serverRooms";
import { ChannelChat } from "./ChannelChat";
import {
  emitChange,
  emitMessages,
  parseChange,
  parseCreated,
} from "./messageApi";

const member = {
  userId: "u_b",
  nickname: "나",
  tag: "1234",
  email: null,
  hasPassword: false,
  speakLang: null,
  listenLang: null,
  aiProcessing: null,
};
const nav = {
  direct: true,
  channelId: "c_41",
  query: { data: undefined },
} as unknown as Navigation;
const update = { ...edited.data.message, text: "수정한 글" };
const original = { ...update, edited_at: null, text: "수정 전 글" };
const fresh = {
  ...original,
  message_id: "m_42",
  channel_seq: "2",
  text: "재접속 중 새 글",
};
function page(items: object[], through = "1") {
  return Response.json({
    items,
    through,
    direct_can_write: true,
    next_before: null,
    next_after: null,
  });
}
function show(fetch: typeof globalThis.fetch) {
  vi.stubGlobal("fetch", (url: string, init: RequestInit) =>
    url.endsWith("/pins")
      ? Promise.resolve(
          Response.json({
            items: [],
            can_pin: true,
            can_unpin: true,
            can_react: true,
          }),
        )
      : fetch(url, init),
  );
  setMember(member);
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <MemoryRouter>
      <QueryClientProvider client={client}>
        <ChannelChat nav={nav} mentionsOnly={false} showAll={vi.fn()} />
      </QueryClientProvider>
    </MemoryRouter>,
  );
  return client;
}
afterEach(() => {
  cleanup();
  setGuest();
  vi.unstubAllGlobals();
});

test("재접속 이력 실패 시 수정한 글을 유지하고 재시도 성공 시 삭제된 글을 제거한다", async () => {
  const fetch = vi
    .fn<typeof globalThis.fetch>()
    .mockResolvedValueOnce(page([original]))
    .mockResolvedValueOnce(
      Response.json({ code: "INTERNAL_ERROR" }, { status: 500 }),
    )
    .mockResolvedValueOnce(page([]));
  show(fetch);
  await screen.findByText("수정 전 글");
  act(() =>
    emitChange(
      member.userId,
      parseChange({ ...edited, data: { message: update } }),
    ),
  );
  expect(screen.getByText("수정한 글")).toBeTruthy();
  act(() => emitChange(member.userId));
  await screen.findByText(/최신 대화를 불러오지 못했어요/);
  expect(screen.getByText("수정한 글")).toBeTruthy();
  expect(screen.queryByText("수정 전 글")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "다시 시도" }));
  await waitFor(() => expect(screen.queryByText("수정한 글")).toBeNull());
  expect(screen.queryByText("수정 전 글")).toBeNull();
});

test("재접속 중 새 메시지와 삭제는 최신 이력 조회가 끝나도 유지한다", async () => {
  let finish!: (response: Response) => void;
  const fetch = vi
    .fn<typeof globalThis.fetch>()
    .mockResolvedValueOnce(page([original]))
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
  const client = show(fetch);
  await screen.findByText("수정 전 글");
  act(() =>
    emitChange(
      member.userId,
      parseChange({ ...edited, data: { message: update } }),
    ),
  );
  act(() => emitChange(member.userId));
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
  act(() => {
    emitMessages(member.userId, "c_41", [
      parseCreated({ type: "message.created", data: { message: fresh } })!,
    ]);
    emitChange(member.userId, { channelId: "c_41", id: "m_41" });
  });
  expect(screen.getByText("재접속 중 새 글")).toBeTruthy();
  // 서버가 먼저 읽어 둔 응답에 삭제된 글이 있어도 삭제 이벤트가 이긴다.
  await act(async () => finish(page([update])));
  await waitFor(() => {
    expect(
      client.getQueryState(["direct-messages", member.userId, "c_41"])
        ?.fetchStatus,
    ).toBe("idle");
    expect(screen.queryByText("수정한 글")).toBeNull();
  });
  expect(screen.getByText("재접속 중 새 글")).toBeTruthy();
});

test("이전 연결에서 진행 중인 첫 이력 요청은 늦게 도착해도 새 결과를 덮지 않는다", async () => {
  let finishOld!: (response: Response) => void;
  const fetch = vi
    .fn<typeof globalThis.fetch>()
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishOld = resolve;
        }),
    )
    .mockResolvedValueOnce(page([update]));
  show(fetch);
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
  act(() => emitChange(member.userId));
  await screen.findByText("수정한 글");
  await act(async () => finishOld(page([original])));
  expect(screen.queryByText("수정 전 글")).toBeNull();
  expect(screen.getByText("수정한 글")).toBeTruthy();
});
