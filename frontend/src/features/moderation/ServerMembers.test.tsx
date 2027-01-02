import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { App } from "../../App";
import { setGuest, useAccount } from "../account/account";
import * as accountApi from "../account/accountApi";
import * as roomApi from "../room/roomApi";

// 이 시험의 순차 응답은 멤버 API 전용이다. 전역 알림 요청은 별도 브라우저 시험에서 검증한다.
vi.mock("../settings/NotificationCenter", async (load) => ({
  ...(await load<typeof import("../settings/NotificationCenter")>()),
  NotificationCenter: () => null,
}));

const example = JSON.parse(
  readFileSync(
    resolve(process.cwd(), "../contracts/member/list.response.json"),
    "utf8",
  ),
);
const path = "/api/v1/servers/s_1/members";
const action = (name: string) => screen.findByRole("button", { name });

function setup(serverId = "s_1") {
  history.replaceState(null, "", "/screens/members?server_id=" + serverId);
  vi.stubEnv("DEV", false);
  vi.spyOn(accountApi, "fetchMe").mockResolvedValue({
    userId: "u_1",
    nickname: "하늘",
    tag: "0001",
    email: null,
    hasPassword: false,
    speakLang: null,
    listenLang: null,
    aiProcessing: null,
  });
  vi.spyOn(roomApi, "currentRoomSession").mockResolvedValue({ state: "none" });
  vi.spyOn(window, "confirm").mockReturnValue(true);
  const transport = vi.fn<typeof fetch>();
  vi.stubGlobal("fetch", transport);
  return transport;
}

afterEach(() => {
  cleanup();
  setGuest();
  useAccount.setState({ status: "checking" }, true);
  history.replaceState(null, "", "/");
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test("소유자가 검색한 멤버를 관리자로 지정하고 회수한 뒤 실제 명단을 다시 읽는다", async () => {
  const promoted = structuredClone(example);
  promoted.members[2].role = "admin";
  const transport = setup()
    .mockResolvedValueOnce(Response.json(example))
    .mockResolvedValueOnce(new Response(null, { status: 204 }))
    .mockResolvedValueOnce(Response.json(promoted))
    .mockResolvedValueOnce(new Response(null, { status: 204 }))
    .mockResolvedValueOnce(Response.json(example));
  render(<App />);
  await screen.findByText("소유자");
  // 이름은 프로필을 여는 버튼이다. 관리와 신고 버튼만 없어야 한다.
  expect(
    screen.queryByRole("button", { name: /하늘.*(관리자|신고)/ }),
  ).toBeNull();
  fireEvent.change(screen.getByRole("searchbox"), {
    target: { value: "0003" },
  });
  expect(screen.queryByText("바다")).toBeNull();
  const assign = await action("구름#0003 관리자 지정");
  vi.mocked(window.confirm).mockReturnValueOnce(false);
  fireEvent.click(assign);
  expect(transport).toHaveBeenCalledTimes(1);
  fireEvent.click(assign);
  fireEvent.click(assign);
  await screen.findByText("관리자 권한 변경 후 목록을 갱신했어요.");
  fireEvent.click(await action("구름#0003 관리자 회수"));
  await action("구름#0003 관리자 지정");
  expect(
    transport.mock.calls.map(([url, init]) => [
      url,
      init?.method,
      init?.credentials,
    ]),
  ).toEqual([
    [path, "GET", "include"],
    [path + "/u_3/roles/admin", "PUT", "include"],
    [path, "GET", "include"],
    [path + "/u_3/roles/admin", "DELETE", "include"],
    [path, "GET", "include"],
  ]);
});

test("이미 거절된 권한으로 변경을 반복하지 않고 최신 목록에서 조작을 숨긴다", async () => {
  setup()
    .mockResolvedValueOnce(Response.json(example))
    .mockResolvedValueOnce(
      Response.json({ code: "FORBIDDEN" }, { status: 403 }),
    )
    .mockResolvedValueOnce(
      Response.json({ ...example, can_assign_admin: false }),
    );
  render(<App />);
  fireEvent.click(await action("바다#0002 관리자 회수"));
  expect((await screen.findByRole("alert")).textContent).toContain(
    "권한이 없어요",
  );
  expect(screen.queryByRole("button", { name: /관리자/ })).toBeNull();
  expect(screen.getByText("관리자")).toBeTruthy();
});

test("다른 서버의 명단을 거부하고 다시 시도할 수 있다", async () => {
  setup()
    .mockResolvedValueOnce(Response.json({ ...example, server_id: "s_2" }))
    .mockResolvedValueOnce(Response.json(example));
  render(<App />);
  fireEvent.click(await action("다시 시도"));
  await action("구름#0003 관리자 지정");
});

test.each(["목록 조회", "구름#0003 관리자 지정", "바다#0002 관리자 회수"])(
  "%s 중 로그인 세션이 끝나면 로그인 화면으로 돌아간다",
  async (operation) => {
    const transport = setup();
    if (operation !== "목록 조회")
      transport.mockResolvedValueOnce(Response.json(example));
    transport.mockResolvedValueOnce(
      Response.json({ code: "LOGIN_REQUIRED" }, { status: 401 }),
    );
    render(<App />);
    if (operation !== "목록 조회") fireEvent.click(await action(operation));
    await screen.findByRole("link", { name: "Google로 계속하기" });
    expect(location.pathname).toBe("/screens/login");
    expect(screen.getByRole("alert").textContent).toContain(
      "로그인이 풀렸어요",
    );
  },
);

test("서버 ID가 경로를 바꿀 수 있으면 명단을 요청하지 않는다", async () => {
  const transport = setup("..");
  render(<App />);
  expect((await screen.findByRole("alert")).textContent).toContain("서버");
  expect(transport).not.toHaveBeenCalled();
});
