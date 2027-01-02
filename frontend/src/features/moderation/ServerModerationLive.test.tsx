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
import {
  createMemoryRouter,
  MemoryRouter,
  Route,
  RouterProvider,
  Routes,
} from "react-router";
import { afterEach, expect, test, vi } from "vitest";
import { ApiError } from "../../shared/api/client";
import { setGuest, setMember } from "../account/account";
import { useServers } from "../channel/serverApi";
import { inviteError } from "../channel/serverInviteApi";
import { usePreferences } from "../settings/usePreferences";
import { listBans } from "./memberApi";
import { ServerMembers } from "./ServerMembers";

const fixture = (name: string) =>
  JSON.parse(
    readFileSync(
      resolve("../contracts/member/" + name + ".response.json"),
      "utf8",
    ),
  );
const owner = {
  userId: "u_1",
  nickname: "하늘",
  tag: "0001",
  email: null,
  hasPassword: false,
  speakLang: null,
  listenLang: null,
  aiProcessing: null,
};
const button = (name: string) => screen.findByRole("button", { name });

function setup() {
  setMember(owner);
  const send = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json(fixture("list")));
  vi.stubGlobal("fetch", send);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <ServerMembers serverId="s_1" />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return send;
}

afterEach(() => {
  cleanup();
  setGuest();
  vi.unstubAllGlobals();
});

test("차단 목록은 다른 서버의 응답과 같은 회원이 중복된 응답을 거부한다", async () => {
  const bans = fixture("bans");
  const send = vi.fn<typeof fetch>();
  vi.stubGlobal("fetch", send);
  for (const invalid of [
    { ...bans, server_id: "s_2" },
    { ...bans, items: [...bans.items, ...bans.items] },
  ]) {
    send.mockResolvedValueOnce(Response.json(invalid));
    await expect(
      listBans("s_1", new AbortController().signal),
    ).rejects.toMatchObject({
      code: "INVALID_RESPONSE",
    });
  }
});

test.each(["상태 충돌", "응답 유실"])(
  "%s 후 제재를 재전송하지 않고 최신 명단을 다시 읽는다",
  async (failure) => {
    const send = setup();
    if (failure === "상태 충돌")
      send.mockResolvedValueOnce(
        Response.json({ code: "MODERATION_CONFLICT" }, { status: 409 }),
      );
    else send.mockRejectedValueOnce(new TypeError("연결 끊김"));
    send.mockResolvedValueOnce(
      Response.json({ ...fixture("list"), can_moderate: false }),
    );
    fireEvent.click(await button("구름#0003 제재"));
    fireEvent.click(await button("타임아웃 확인"));
    expect((await screen.findByRole("alert")).textContent).toContain(
      "최신 목록",
    );
    expect(screen.queryByRole("button", { name: "구름#0003 제재" })).toBeNull();
    expect(send.mock.calls.map(([, init]) => init?.method)).toEqual([
      "GET",
      "PUT",
      "GET",
    ]);
  },
);

const until = "2099-01-02T07:00:00.123456Z";
const bannedAt = fixture("bans").items[0].banned_at;
test.each([
  ["타임아웃", null, { duration_seconds: 3600 }],
  [
    "타임아웃",
    until,
    { duration_seconds: 3600, expected_timeout_until: until },
  ],
  ["타임아웃 해제", until, { expected_timeout_until: until }],
  ["내보내기", until, {}],
  ["차단 해제", null, { reason: "재검토", expected_banned_at: bannedAt }],
])(
  "%s 요청에 화면에서 본 제재 시각(%s)을 보내고 409면 다시 보내지 않는다",
  async (action, timeout_until, fields) => {
    setMember(owner);
    const list = fixture("list");
    list.members[2].timeout_until = timeout_until;
    const send = vi.fn<typeof fetch>(async (path, init) => {
      if (init?.method !== "GET")
        return Response.json({ code: "MODERATION_CONFLICT" }, { status: 409 });
      return Response.json(
        String(path).endsWith("/bans") ? fixture("bans") : list,
      );
    });
    vi.stubGlobal("fetch", send);
    const unban = action === "차단 해제";
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter
          initialEntries={[
            "/screens/members?server_id=s_1" + (unban ? "&view=bans" : ""),
          ]}
        >
          <ServerMembers serverId="s_1" />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    fireEvent.click(await button("구름#0003 " + (unban ? action : "제재")));
    if (unban)
      fireEvent.change(screen.getByRole("textbox"), {
        target: { value: "재검토" },
      });
    else fireEvent.click(await button(action));
    fireEvent.click(await button(action + " 확인"));
    expect((await screen.findByRole("alert")).textContent).toContain(
      "상태가 달라졌어요",
    );
    const writes = send.mock.calls.filter(([, init]) => init?.method !== "GET");
    expect(writes).toHaveLength(1);
    expect(JSON.parse(String(writes[0][1]?.body))).toEqual({
      expected_user_id: "u_1",
      request_id: expect.any(String),
      ...fields,
    });
  },
);

test("내보내기는 재가입하면 일반 멤버가 된다는 점과 비공개 서버의 초대 조건을 안내한다", async () => {
  setup();
  fireEvent.click(await button("구름#0003 제재"));
  fireEvent.click(await button("내보내기"));
  const text = screen.getByRole("dialog").textContent;
  expect(text).toContain("다시 가입하면 일반 멤버로 참여하게 돼요");
  expect(text).toContain("비공개 서버는 유효한 초대가 필요해요");
  expect(text).not.toContain("역할을 삭제");
});

test("회원이 바뀌면 이전 제재 확인창과 입력을 지우고 새 회원의 권한을 조회한다", async () => {
  const send = setup();
  fireEvent.click(await button("구름#0003 제재"));
  fireEvent.change(screen.getByRole("textbox"), {
    target: { value: "시험 사유" },
  });
  send.mockResolvedValueOnce(
    Response.json({
      ...fixture("list"),
      can_assign_admin: false,
      can_moderate: false,
    }),
  );
  act(() =>
    setMember({ ...owner, userId: "u_2", nickname: "바다", tag: "0002" }),
  );
  await button("서버 나가기");
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.queryByDisplayValue("시험 사유")).toBeNull();
  expect(send.mock.calls.map(([, init]) => init?.method)).toEqual([
    "GET",
    "GET",
  ]);
});

test("가입 차단은 초대 만료와 구분해 안내한다", () => {
  expect(inviteError(new ApiError("SERVER_BANNED", 403))).toContain("차단");
});

function MembershipLists() {
  const servers = useServers();
  const { query } = usePreferences();
  return (
    <ul>
      {servers.data?.map((item) => (
        <li key={"server-" + item.serverId}>{item.name} 목록</li>
      ))}
      {query.data?.targets.map((item) => (
        <li key={item.serverId}>{item.serverName} 알림</li>
      ))}
    </ul>
  );
}

test.each(["성공", "유실"])(
  "탈퇴 응답 %s 시 재전송 없이 서버와 알림 목록을 갱신해 나간 서버만 지운다",
  async (result) => {
    setMember({ ...owner, userId: "u_3", nickname: "구름", tag: "0003" });
    let joined = true;
    const leave = vi.fn(() => {
      joined = false;
      if (result === "유실") throw new TypeError("응답 유실");
      return new Response(null, { status: 204 });
    });
    const servers = vi.fn(() => {
      const server = JSON.parse(
        readFileSync(resolve("../contracts/server/list.response.json"), "utf8"),
      ).items[0];
      return Response.json({
        items: [
          { ...server, server_id: "s_2", name: "다른 서버" },
          ...(joined ? [{ ...server, name: "연습 서버" }] : []),
        ],
      });
    });
    const settings = vi.fn(() =>
      Response.json({
        user_id: "u_3",
        mode: "ALL",
        mentions: true,
        allow_mentions_when_muted: false,
        targets: [
          { server_id: "s_2", server_name: "다른 서버" },
          ...(joined ? [{ server_id: "s_1", server_name: "연습 서버" }] : []),
        ],
      }),
    );
    vi.stubGlobal("fetch", async (path: string, init: RequestInit) => {
      if (path === "/api/v1/servers") return servers();
      if (path.endsWith("/notification-settings")) return settings();
      if (!joined && path === "/api/v1/servers/s_1/members")
        return Response.json({ code: "FORBIDDEN" }, { status: 403 });
      if (path === "/api/v1/servers/s_1/members")
        return Response.json({
          ...fixture("list"),
          can_assign_admin: false,
          can_moderate: false,
        });
      if (
        path === "/api/v1/servers/s_1/members/me" &&
        init.method === "DELETE"
      ) {
        return leave();
      }
      throw new Error(path);
    });
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <MembershipLists />
          <Routes>
            <Route path="/" element={<ServerMembers serverId="s_1" />} />
            <Route path="/screens/home" element={<p>홈 화면</p>} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    await screen.findByText("연습 서버 목록");
    await screen.findByText("연습 서버 알림");
    fireEvent.click(await button("서버 나가기"));
    fireEvent.click(await button("서버 나가기 확인"));
    if (result === "성공") await screen.findByText("홈 화면");
    else await screen.findByRole("alert");
    expect(leave).toHaveBeenCalledTimes(1);
    expect(servers).toHaveBeenCalledTimes(2);
    expect(screen.queryByText("연습 서버 목록")).toBeNull();
    expect(screen.getByText("다른 서버 목록")).toBeTruthy();
    expect(settings).toHaveBeenCalledTimes(2);
    expect(screen.queryByText("연습 서버 알림")).toBeNull();
    expect(screen.getByText("다른 서버 알림")).toBeTruthy();
  },
);

function openSettings(search = "") {
  setMember(owner);
  const send = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json(fixture("list")))
    .mockImplementation(async () => Response.json(fixture("bans")));
  vi.stubGlobal("fetch", send);
  const router = createMemoryRouter(
    [{ path: "/screens/members", element: <ServerMembers serverId="s_1" /> }],
    { initialEntries: ["/screens/members?server_id=s_1" + search] },
  );
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { router, send };
}

test("서버 설정 탐색에만 차단 목록을 표시하고 뒤로 가면 멤버 관리로 복귀한다", async () => {
  const { router } = openSettings();
  const side = within(await screen.findByRole("complementary"));
  await side.findByText("연습 서버");
  expect(
    side.getByRole("link", { name: "서버로 돌아가기" }).getAttribute("href"),
  ).toContain("server_id=s_1");
  const nav = within(side.getByRole("navigation", { name: "서버 관리" }));
  expect(
    nav.getByRole("link", { name: "역할 관리" }).getAttribute("href"),
  ).toBe("/screens/roles?server_id=s_1");
  expect(
    nav.getByRole("button", { name: "멤버 관리", current: "page" }),
  ).toBeTruthy();
  const bans = nav.getByRole("button", { name: "차단 목록" });
  expect(screen.getAllByRole("button", { name: "차단 목록" })).toEqual([bans]);
  fireEvent.click(bans);
  await button("구름#0003 차단 해제");
  expect(router.state.location.search).toBe("?server_id=s_1&view=bans");
  expect(bans.getAttribute("aria-current")).toBe("page");
  await act(async () => {
    await router.navigate(-1);
  });
  await button("구름#0003 제재");
  expect(screen.queryByRole("region", { name: "차단 목록" })).toBeNull();
  expect(router.state.location.search).toBe("?server_id=s_1");
});

test("제재 권한 없는 회원은 차단 목록 주소를 열어도 명단만 요청한다", async () => {
  setMember({ ...owner, userId: "u_3", nickname: "구름", tag: "0003" });
  const send = vi.fn<typeof fetch>().mockResolvedValueOnce(
    Response.json({
      ...fixture("list"),
      can_assign_admin: false,
      can_moderate: false,
    }),
  );
  vi.stubGlobal("fetch", send);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter
        initialEntries={["/screens/members?server_id=s_1&view=bans"]}
      >
        <ServerMembers serverId="s_1" />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  await button("서버 나가기");
  expect(screen.queryByRole("button", { name: "차단 목록" })).toBeNull();
  expect(screen.queryByRole("region", { name: "차단 목록" })).toBeNull();
  expect(send.mock.calls.map(([path]) => path)).toEqual([
    "/api/v1/servers/s_1/members",
  ]);
});

test("제재 확인창에서 차단 목록으로 돌아갔다 다시 앞으로 가도 창과 사유를 복원하지 않는다", async () => {
  const { router, send } = openSettings("&view=bans");
  await button("구름#0003 차단 해제");
  fireEvent.click(await button("멤버 관리"));
  fireEvent.click(await button("바다#0002 제재"));
  fireEvent.change(screen.getByRole("textbox"), {
    target: { value: "취소할 사유" },
  });
  await act(async () => {
    await router.navigate(-1);
  });
  await button("구름#0003 차단 해제");
  expect(screen.queryByRole("dialog")).toBeNull();
  await act(async () => {
    await router.navigate(1);
  });
  const open = await button("바다#0002 제재");
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.click(open);
  expect(screen.queryByDisplayValue("취소할 사유")).toBeNull();
  expect(send.mock.calls.every(([, init]) => init?.method === "GET")).toBe(
    true,
  );
});
