import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, expect, test, vi } from "vitest";
import changed from "../../../../contracts/error.room_session_changed.json";
import current from "../../../../contracts/room/current.response.json";
import request from "../../../../contracts/room/resume.request.json";
import resumed from "../../../../contracts/room/resume.response.json";
import { AvailableRoom, RoomRecovery } from "./RoomRecovery";
import { useSession } from "./session";

afterEach(() => {
  cleanup();
  useSession.setState({ current: null });
  vi.unstubAllGlobals();
});

test.each(["none", "no_session"])(
  "참여 조회 실패 후 다시 확인해 방이 없으면 복귀와 재시도 버튼을 숨긴다 (%s)",
  async (state) => {
    const fetch = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("offline"))
      .mockResolvedValueOnce(Response.json({ state }));
    vi.stubGlobal("fetch", fetch);
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <AvailableRoom />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    const retry = await screen.findByRole("button", {
      name: "참여 상태 다시 확인",
    });
    expect(screen.queryByText("기존 방으로 돌아가기")).toBeNull();
    expect(fetch).toHaveBeenCalledTimes(1);
    fireEvent.click(retry);
    await waitFor(() => expect(screen.queryByRole("button")).toBeNull());
    expect(fetch).toHaveBeenCalledTimes(2);
    for (const n of [1, 2])
      expect(fetch).toHaveBeenNthCalledWith(
        n,
        "/api/v1/room-sessions/current",
        expect.objectContaining({ method: "GET", credentials: "include" }),
      );
    expect(useSession.getState().current).toBeNull();
  },
);

function recover(state = current.state, code?: string) {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ ...current, state }));
  vi.stubGlobal("fetch", fetch);
  render(
    <MemoryRouter>
      <RoomRecovery code={code} />
    </MemoryRouter>,
  );
  fireEvent.click(screen.getByRole("button", { name: "기존 방으로 돌아가기" }));
  return fetch;
}

test("탭 이동을 취소하면 기존 토큰을 교체하지 않고 확인을 거쳐야만 복귀한다", async () => {
  const fetch = recover();
  fireEvent.click(await screen.findByRole("button", { name: "취소" }));
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(fetch).toHaveBeenCalledWith(
    "/api/v1/room-sessions/current",
    expect.objectContaining({ method: "GET", credentials: "include" }),
  );
  expect(useSession.getState().current).toBeNull();
  fetch
    .mockResolvedValueOnce(Response.json(current))
    .mockResolvedValueOnce(Response.json(resumed));
  fireEvent.click(screen.getByRole("button", { name: "기존 방으로 돌아가기" }));
  fireEvent.click(
    await screen.findByRole("button", { name: "여기서 이어가기" }),
  );
  await screen.findByRole("button", { name: "기존 방으로 돌아가기" });
  expect(fetch).toHaveBeenCalledTimes(3);
  expect(fetch).toHaveBeenLastCalledWith(
    "/api/v1/room-sessions/resume",
    expect.objectContaining({ method: "POST", credentials: "include" }),
  );
  expect(JSON.parse(fetch.mock.calls[2][1].body)).toEqual(request);
  expect(useSession.getState().current).toMatchObject({
    participantId: current.participant_id,
    roomId: current.room_id,
    sessionVersion: resumed.session_version,
    roomToken: resumed.room_token,
    livekitToken: resumed.livekit_token,
    resumeTarget: "call",
  });
});

test("확인 중인 참여는 토큰을 요청하지 않고 재조회 후 초대 코드와 함께 복귀한다", async () => {
  const fetch = recover("pending", "123456");
  await screen.findByText(/이전 연결을 확인 중/);
  expect(fetch).toHaveBeenCalledTimes(1);
  fetch
    .mockResolvedValueOnce(Response.json({ ...current, state: "ready" }))
    .mockResolvedValueOnce(
      Response.json({ ...resumed, resume_target: "room" }),
    );
  fireEvent.click(screen.getByRole("button", { name: "참여 상태 다시 확인" }));
  await screen.findByRole("button", { name: "기존 방으로 돌아가기" });
  expect(JSON.parse(fetch.mock.calls[2][1].body)).toEqual({
    ...request,
    confirm_transfer: false,
    code: "123456",
  });
  expect(useSession.getState().current?.resumeTarget).toBe("room");
});

test.each([
  ["방 불일치", { ...resumed, room_id: "r_other" }, 200],
  ["참여자 불일치", { ...resumed, participant_id: "p_other" }, 200],
  ["이전 버전", { ...resumed, session_version: current.session_version }, 200],
  ["잘못된 복귀 대상", { ...resumed, resume_target: "other" }, 200],
  ["동시 복귀 충돌", changed, 409],
] as const)(
  "복귀 실패 시 세션을 만들지 않고 재조회를 안내한다 (%s)",
  async (_, body, status) => {
    const fetch = recover("reconnecting");
    fetch.mockResolvedValueOnce(Response.json(body, { status }));
    await screen.findByRole("button", { name: "참여 상태 다시 확인" });
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(useSession.getState().current).toBeNull();
    if (status === 409)
      expect(screen.getByRole("status").textContent).toContain(
        "참여 상태가 바뀌었",
      );
  },
);

test("복귀 처리 중 새 방에 들어가면 뒤늦은 응답이 세션을 덮어쓰지 않는다", async () => {
  const fetch = recover("ready");
  const next = {
    roomId: "r_next",
    participantId: "p_next",
    roomToken: "test",
    livekitToken: "media",
  };
  fetch.mockImplementationOnce(async () => {
    useSession.setState({ current: next });
    return Response.json(resumed);
  });
  await screen.findByRole("button", { name: "기존 방으로 돌아가기" });
  expect(useSession.getState().current).toBe(next);
});
