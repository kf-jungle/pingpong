import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router";
import { afterEach, expect, test, vi } from "vitest";
import { useAccount } from "../account/account";
import { readReturnPath, rememberFriendRequest } from "../account/returnPath";
import { useSession } from "../room/session";
import { App } from "../../App";
import * as roomApi from "../room/roomApi";
import me from "../../../../contracts/account/me.response.json";
import { FriendPanel } from "./FriendPanel";
import friend from "../../../../contracts/friend/accepted.response.json";
import friends from "../../../../contracts/friend/friends.response.json";
import requests from "../../../../contracts/friend/requests.response.json";
import payload from "../../../../contracts/friend/send.request.json";
import sent from "../../../../contracts/friend/send.response.json";
import { sendRequest } from "./friendApi";

function open(path: string) {
  useAccount.setState(
    {
      status: "member",
      member: {
        userId: "u_1",
        nickname: "민수",
        tag: "0427",
        hasPassword: true,
        email: null,
        listenLang: null,
        speakLang: null,
        aiProcessing: null,
      },
    },
    true,
  );
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route
            path="/screens/friends"
            element={<FriendPanel requests={false} />}
          />
          <Route
            path="/screens/friend-requests"
            element={<FriendPanel requests />}
          />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
afterEach(() => {
  cleanup();
  useSession.setState({ current: null });
  useAccount.setState({ status: "checking" }, true);
  sessionStorage.clear();
  localStorage.clear();
  history.replaceState(null, "", "/");
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
test("게스트가 이메일 로그인 후 친구 요청 화면으로 돌아오면 전송을 누를 때까지 입력만 복원한다", async () => {
  vi.stubEnv("DEV", false);
  vi.spyOn(roomApi, "currentRoomSession").mockResolvedValue({ state: "none" });
  const mock = vi.fn(async (url: string, init: RequestInit) => {
    if (url === "/api/v1/me")
      return Response.json({ code: "LOGIN_REQUIRED" }, { status: 401 });
    if (url === "/api/v1/auth/password/login")
      return Response.json({ ...me, has_password: true });
    if (url === "/api/v1/friend-requests")
      return Response.json(
        init.method === "POST" ? sent : { received: [], sent: [] },
      );
    return Response.json({ code: "NOT_FOUND" }, { status: 404 });
  });
  vi.stubGlobal("fetch", mock);
  history.replaceState(null, "", "/screens/friend-requests");
  render(<App />);
  fireEvent.change(await screen.findByLabelText("닉네임"), {
    target: { value: payload.nickname },
  });
  fireEvent.change(screen.getByLabelText("식별번호"), {
    target: { value: payload.tag },
  });
  fireEvent.click(screen.getByText("로그인·가입 후 계속"));
  fireEvent.change(await screen.findByLabelText("이메일"), {
    target: { value: me.email },
  });
  fireEvent.change(screen.getByLabelText("비밀번호"), {
    target: { value: "example-for-test" },
  });
  fireEvent.click(screen.getByRole("button", { name: "로그인" }));
  await screen.findByText("받은 친구 요청이 없어요.");
  expect(screen.getByDisplayValue(payload.nickname)).toBeTruthy();
  expect(screen.getByDisplayValue(payload.tag)).toBeTruthy();
  expect(sessionStorage.getItem("pingpong:return")).toBeNull();
  const navigation = JSON.stringify(history.state);
  expect(navigation).not.toContain(JSON.stringify(payload.nickname));
  expect(navigation).not.toContain(JSON.stringify(payload.tag));
  const sentRequests = () =>
    mock.mock.calls.filter(
      ([url, init]) =>
        url === "/api/v1/friend-requests" && init.method === "POST",
    );
  expect(sentRequests()).toHaveLength(0);
  fireEvent.click(screen.getByText("친구 요청 보내기"));
  await screen.findByText("친구 요청이 수락을 기다리고 있어요.");
  expect(sentRequests()[0][1].body).toBe(JSON.stringify(payload));
});
test("역방향 자동 수락과 기존 대기 응답을 구분한다", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValueOnce(Response.json(friend))
      .mockResolvedValueOnce(Response.json(sent)),
  );
  expect(await sendRequest(payload.nickname, payload.tag)).toContain(
    "친구가 됐어요",
  );
  expect(await sendRequest(payload.nickname, payload.tag)).toContain(
    "기다리고",
  );
});
test.each(["수락", "거절"])(
  "받은 요청 %s 뒤 목록을 다시 조회한다",
  async (label) => {
    const accept = label === "수락";
    const received = { ...sent, from_user: friend, to_user: sent.from_user };
    const mock = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ received: [received], sent: [] }))
      .mockResolvedValueOnce(
        accept ? Response.json(friend) : new Response(null, { status: 204 }),
      )
      .mockResolvedValueOnce(Response.json(requests));
    vi.stubGlobal("fetch", mock);
    open("/screens/friend-requests");
    fireEvent.click(await screen.findByText(label));
    await screen.findByText("수락 대기 중");
    expect(mock.mock.calls[1][0]).toBe(
      "/api/v1/friend-requests/fr_1/" + (accept ? "accept" : "decline"),
    );
    expect(mock.mock.calls[1][1].method).toBe("POST");
  },
);
test("잘못된 응답은 다시 조회하고 삭제를 확인한 뒤에만 요청한다", async () => {
  const mock = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({ items: [{ ...friend, user_id: ".." }] }),
    )
    .mockResolvedValueOnce(Response.json(friends))
    .mockResolvedValueOnce(new Response(null, { status: 204 }))
    .mockResolvedValueOnce(Response.json({ items: [] }));
  vi.stubGlobal("fetch", mock);
  open("/screens/friends");
  await screen.findByRole("alert");
  fireEvent.click(screen.getByText("새로고침"));
  fireEvent.click(await screen.findByRole("button", { name: "친구 삭제" }));
  fireEvent.click(screen.getByText("취소"));
  expect(mock).toHaveBeenCalledTimes(2);
  fireEvent.click(screen.getByRole("button", { name: "친구 삭제" }));
  fireEvent.click(screen.getByText("삭제"));
  await screen.findByText("아직 추가한 친구가 없어요.");
  expect(mock.mock.calls[2][0]).toBe("/api/v1/friends/u_2");
  expect(mock.mock.calls[2][1].method).toBe("DELETE");
});
test("회원 세션이 만료되면 조회 결과를 지우고 로그인으로 안내한다", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({ code: "LOGIN_REQUIRED" }, { status: 401 }),
      ),
  );
  open("/screens/friends");
  await waitFor(() => expect(useAccount.getState().status).toBe("guest"));
  expect(await screen.findByText("로그인·가입 후 계속")).toBeTruthy();
});

function guestInRoom() {
  useAccount.setState({ status: "guest", expired: false }, true);
  useSession.setState({
    current: {
      roomId: "r_friend",
      participantId: "p_friend",
      roomToken: "mock-room",
      livekitToken: "mock-call",
    },
  });
  render(
    <MemoryRouter initialEntries={["/screens/friend-requests"]}>
      <Routes>
        <Route
          path="/screens/friend-requests"
          element={<FriendPanel requests />}
        />
        <Route path="/rooms/current" element={<p>내 방</p>} />
      </Routes>
    </MemoryRouter>,
  );
  fireEvent.change(screen.getByLabelText("닉네임"), {
    target: { value: payload.nickname },
  });
  fireEvent.change(screen.getByLabelText("식별번호"), {
    target: { value: payload.tag },
  });
}
test("게스트에게 임시 저장 기간과 방에 새로 입장할 때 삭제를 알리고 방으로 복귀한다", async () => {
  guestInRoom();
  expect(screen.getByText(/30분.*방에 새로 입장하면.*삭제/)).toBeTruthy();
  const save = screen.getByRole("button", { name: "저장하고 방으로 돌아가기" });
  fireEvent.change(screen.getByLabelText("닉네임"), {
    target: { value: "가".repeat(21) },
  });
  expect(save.hasAttribute("disabled")).toBe(true);
  fireEvent.change(screen.getByLabelText("닉네임"), {
    target: { value: payload.nickname },
  });
  fireEvent.click(save);
  expect(await screen.findByText("내 방")).toBeTruthy();
  expect(readReturnPath()).toMatchObject({
    path: "/screens/friend-requests",
    draft: payload,
  });
  expect(useSession.getState().current?.roomId).toBe("r_friend");
});
test("임시 저장 후 31분이 지나면 입력을 복원하지 않고 저장소에서도 지운다", () => {
  const now = Date.now();
  const clock = vi.spyOn(Date, "now").mockReturnValue(now);
  expect(rememberFriendRequest(payload.nickname, payload.tag)).toBe(true);
  expect(readReturnPath()).toMatchObject({ draft: payload });
  clock.mockReturnValue(now + 31 * 60 * 1000);
  expect(readReturnPath()).toBeNull();
  expect(sessionStorage.length).toBe(0);
});
test("저장소가 막힌 경우 입력을 유지하고 로그인 뒤 재입력을 안내한다", async () => {
  guestInRoom();
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new DOMException("저장 불가", "SecurityError");
  });
  fireEvent.click(
    screen.getByRole("button", { name: "저장하고 방으로 돌아가기" }),
  );
  expect((await screen.findByRole("alert")).textContent).toContain(
    "저장할 수 없어요",
  );
  expect(screen.getByDisplayValue(payload.nickname)).toBeTruthy();
  expect(screen.getByDisplayValue(payload.tag)).toBeTruthy();
  expect(readReturnPath()).toBeNull();
});
