import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, expect, test, vi } from "vitest";
import * as roomApi from "../room/roomApi";
import { RoomCallBar, ServerCallSlot } from "../room/RoomCallBar";
import { useRoomCall } from "../room/roomCall";
import { roomDetailSchema } from "../room/roomSchemas";
import { useRoomSession } from "../room/roomSession";
import { useSession } from "../room/session";
import { Recruitment } from "../party/Recruitment";
import { PartySidebar } from "./PartySidebar";

const detail = roomDetailSchema.parse(
  JSON.parse(
    readFileSync(
      resolve(process.cwd(), "../contracts/room/detail.response.json"),
      "utf8",
    ),
  ),
);

const example = {
  name: "듀오 파티",
  game: "pubg",
  map: null,
  langs: ["ko" as const],
  participants: 1,
  capacity: 4,
  inviteCode: "other",
};

function openParty(entryCode?: string) {
  const search = vi.spyOn(roomApi, "searchPublicParties");
  search.mockResolvedValue({ items: [], nextBefore: null });
  const current = {
    entryCode,
    roomId: "r_sidebar",
    participantId: detail.myParticipantId,
    roomToken: "<room_token>",
    livekitToken: "<livekit_token>",
  };
  useSession.setState({ current });
  useRoomSession.setState({
    roomId: current.roomId,
    myParticipantId: current.participantId,
    connectionState: "connected",
    room: { ...detail.room, visibility: "public" },
    invite: entryCode ? null : detail.invite,
    mySettings: detail.mySettings,
    participants: Object.fromEntries(
      detail.participants.map((p) => [p.participantId, p]),
    ),
  });
  const call = {
    connection: "connected" as const,
    micOn: false,
    soundBlocked: false,
    interpretation: "off" as const,
    speaking: ["p_2", "unknown"],
    volumes: { p_2: 0, unknown: 1 },
  };
  useRoomCall.setState({ call });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <PartySidebar onSelect={() => {}} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return call;
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  useSession.setState({ current: null });
  useRoomSession.setState(useRoomSession.getInitialState(), true);
  useRoomCall.setState(useRoomCall.getInitialState(), true);
});

test("방 참여자 중 통화에 연결된 사람만 발화자와 언어를 표시하고 음량 0도 포함한다", () => {
  const call = openParty();
  const room = screen.getByRole("link", { name: /에란겔 스쿼드/ });
  expect(room.getAttribute("href")).toBe("/rooms/current");
  expect(room.textContent).toContain("2/4");
  const voice = within(screen.getByRole("list", { name: "음성 참여자" }));
  expect(voice.getAllByRole("listitem")).toHaveLength(2);
  expect(voice.getByRole("img", { name: "마이크 꺼짐" })).toBeTruthy();
  expect(voice.getByRole("button", { name: "Emma 음량 설정" })).toBeTruthy();
  expect(voice.getByText("EN")).toBeTruthy();
  expect(voice.getAllByRole("img", { name: "말하는 중" })).toHaveLength(1);
  act(() => useRoomCall.setState({ call: { ...call, volumes: {} } }));
  expect(voice.queryByText("Emma")).toBeNull();
  expect(voice.queryByRole("img", { name: "말하는 중" })).toBeNull();
  expect(room.textContent).toContain("2/4");
  act(() => useRoomCall.setState({ call: null }));
  expect(screen.queryByRole("list", { name: "음성 참여자" })).toBeNull();
  expect(room.isConnected).toBe(true);
});

test("재연결과 권한 만료, 다른 방으로 전환 중에는 이전 음성 명단을 남기지 않는다", () => {
  const call = openParty();
  act(() =>
    useRoomCall.setState({ call: { ...call, connection: "reconnecting" } }),
  );
  expect(screen.queryByText("Emma")).toBeNull();
  act(() => useRoomCall.setState({ call }));
  expect(screen.getByText("Emma")).toBeTruthy();
  act(() => useRoomSession.setState({ syncErrorCode: "SYNC_FAILED" }));
  expect(screen.queryByText("Emma")).toBeNull();
  act(() =>
    useRoomSession.setState({ syncErrorCode: null, roomId: "r_other" }),
  );
  expect(screen.queryByRole("region")).toBeNull();
  act(() =>
    useRoomSession.setState({
      roomId: "r_sidebar",
      authErrorCode: "ROOM_TOKEN_INVALID",
    }),
  );
  expect(screen.queryByRole("region")).toBeNull();
});

test("사이드바를 접어도 통화 조작부는 하나만 남고 종료 후에는 방 복귀 링크만 보인다", () => {
  const call = openParty();
  const panel = (open: boolean) => (
    <MemoryRouter initialEntries={["/screens/channel-text"]}>
      {open && <ServerCallSlot />}
      <RoomCallBar />
    </MemoryRouter>
  );
  const { rerender, container } = render(panel(true));
  const controls = () =>
    screen.getByRole("complementary", { name: "음성 통화" });
  expect(controls().parentElement?.className).toBe("server-call-slot");
  rerender(panel(false));
  expect(controls().parentElement).toBe(container);
  expect(screen.getAllByRole("button", { name: "통화 나가기" })).toHaveLength(
    1,
  );
  rerender(panel(true));
  expect(controls().parentElement?.className).toBe("server-call-slot");
  act(() => useRoomCall.setState({ call: null }));
  expect(screen.queryByRole("button", { name: "안내 닫기" })).toBeNull();
  expect(screen.getByRole("link", { name: "방으로 돌아가기" })).toBeTruthy();
  act(() => useRoomCall.setState({ call }));
  expect(screen.getAllByRole("button", { name: "마이크" })).toHaveLength(1);
});

function showBoard() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={["/screens/party-board?server_id=s1"]}>
        <Recruitment
          server={{
            serverId: "s1",
            name: "게임",
            guest: false,
            failed: false,
            pending: false,
            empty: false,
            channel: undefined,
            canCreateChannel: false,
          }}
        />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return within(screen.getByRole("region", { name: "전체 공개 파티" }));
}

test.each([undefined, "my-link"])(
  "내 방 명단만 사이드바에 남고 동명 파티는 모집에서 구분한다 (%s)",
  async (code) => {
    openParty(code);
    expect(roomApi.searchPublicParties).not.toHaveBeenCalled();
    const sameName = { ...example, name: detail.room.name };
    vi.mocked(roomApi.searchPublicParties).mockResolvedValue({
      items: [{ ...sameName, inviteCode: code ?? "k7Qx2m" }, sameName],
      nextBefore: null,
    });
    const board = showBoard();
    const join = await board.findByRole("button", {
      name: detail.room.name + " 참여하기",
    });
    expect(board.getAllByText(detail.room.name)).toHaveLength(2);
    const mine = within(screen.getByRole("region", { name: "참여 중인 파티" }));
    expect(mine.getByRole("link").nextElementSibling).toBe(
      mine.getByRole("list", { name: "음성 참여자" }),
    );
    fireEvent.click(join);
    fireEvent.click(screen.getByRole("button", { name: "취소" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(useSession.getState().current?.roomId).toBe("r_sidebar");
    expect(useRoomCall.getState().call?.connection).toBe("connected");
  },
);

test("자리가 차면 퇴장하지 않고 입장 전에 현재 방을 보존한다", async () => {
  openParty("123456");
  const leave = vi.spyOn(roomApi, "leaveRoom");
  vi.mocked(roomApi.searchPublicParties).mockResolvedValue({
    items: [example],
    nextBefore: null,
  });
  vi.spyOn(roomApi, "previewInvite").mockResolvedValue({
    ...example,
    participants: 4,
  });
  const board = showBoard();
  fireEvent.click(
    await board.findByRole("button", { name: "듀오 파티 참여하기" }),
  );
  fireEvent.click(screen.getByRole("button", { name: "나가고 계속하기" }));
  await screen.findByText(/방이 가득 찼어요/);
  expect(leave).not.toHaveBeenCalled();
  expect(useRoomSession.getState().afterLeave).toBeNull();
});

test("추가 페이지 실패 시 현재 통화와 기존 목록을 유지하고 재시도한다", async () => {
  openParty();
  vi.mocked(roomApi.searchPublicParties)
    .mockResolvedValueOnce({ items: [example], nextBefore: "older" })
    .mockRejectedValueOnce(new Error("network"))
    .mockResolvedValue({
      items: [{ ...example, name: "다른 파티", inviteCode: "another" }],
      nextBefore: null,
    });
  const board = showBoard();
  fireEvent.click(await board.findByRole("button", { name: "더 보기" }));
  const retry = await board.findByRole("button", { name: "다시 시도" });
  expect(board.getByText(example.name)).toBeTruthy();
  fireEvent.click(retry);
  await board.findByText("다른 파티");
  expect(useRoomCall.getState().call?.connection).toBe("connected");
});
