import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { App } from "../../App";
import { setGuest, useAccount } from "../account/account";
import * as accountApi from "../account/accountApi";
import * as roomApi from "../room/roomApi";

// 순서대로 준비한 멤버·역할 응답을 전역 알림 조회가 먼저 소비하지 않게 한다.
vi.mock("../settings/NotificationCenter", async (load) => ({
  ...(await load<typeof import("../settings/NotificationCenter")>()),
  NotificationCenter: () => null,
}));

function fixture(file: string) {
  return JSON.parse(
    readFileSync(resolve(process.cwd(), "../contracts/member", file), "utf8"),
  );
}

const members = fixture("list.response.json");
const list = fixture("roles.response.json");
const [first, second] = list.roles;
const path = "/api/v1/servers/s_1";
const action = (name: string) => screen.findByRole("button", { name });

function setup(serverId = "s_1") {
  history.replaceState(null, "", "/screens/roles?server_id=" + serverId);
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

test("역할을 만들고 다른 역할을 위로 올리면 서버가 돌려준 순서를 사용한다", async () => {
  const transport = setup()
    .mockResolvedValueOnce(Response.json(members))
    .mockResolvedValueOnce(Response.json({ ...list, roles: [] }))
    .mockResolvedValueOnce(Response.json(first, { status: 201 }))
    .mockResolvedValueOnce(Response.json(members))
    .mockResolvedValueOnce(Response.json(list))
    .mockResolvedValueOnce(Response.json({ ...second, position: 1 }))
    .mockResolvedValueOnce(Response.json(members))
    .mockResolvedValueOnce(
      Response.json({
        ...list,
        roles: [
          { ...second, position: 1 },
          { ...first, position: 2 },
        ],
      }),
    );
  render(<App />);
  fireEvent.click(await action("역할 만들기"));
  fireEvent.change(screen.getByLabelText("역할 이름"), {
    target: { value: first.name },
  });
  fireEvent.change(screen.getByLabelText("역할 색상"), {
    target: { value: first.color },
  });
  fireEvent.click(screen.getByRole("checkbox", { name: "멤버 관리" }));
  fireEvent.click(await action("저장"));
  fireEvent.click(await action("채널 담당 위로"));
  await waitFor(() => {
    const order = screen.getByRole("list", { name: "역할 순위" });
    expect(order.firstElementChild?.textContent).toContain("채널 담당");
  });
  const [, , [url, create], , , [target, move]] = transport.mock.calls;
  expect([url, create?.method]).toEqual([path + "/roles", "POST"]);
  expect(JSON.parse(String(create?.body))).toEqual({
    ...fixture("role.create.request.json"),
    color: first.color.toLowerCase(),
  });
  expect([target, move?.method]).toEqual([
    path + "/roles/" + second.role_id,
    "PATCH",
  ]);
  expect(JSON.parse(String(move?.body))).toEqual(
    fixture("role.update.request.json"),
  );
});

test("겸임 부여 응답을 잃어도 다시 조회하고 회수 시 다른 역할은 유지한다", async () => {
  const before = structuredClone(members);
  before.members[2].role_ids = [second.role_id];
  const after = structuredClone(before);
  after.members[2].role_ids.unshift(first.role_id);
  const transport = setup()
    .mockResolvedValueOnce(Response.json(before))
    .mockResolvedValueOnce(Response.json(list))
    .mockRejectedValueOnce(new TypeError("연결 끊김"))
    .mockResolvedValueOnce(Response.json(after))
    .mockResolvedValueOnce(Response.json(list))
    .mockResolvedValueOnce(new Response(null, { status: 204 }))
    .mockResolvedValueOnce(Response.json(before))
    .mockResolvedValueOnce(Response.json(list));
  render(<App />);
  fireEvent.click(await action("구름#0003 운영진 부여"));
  await screen.findByRole("alert");
  expect(screen.getByText("멤버 관리 · 채널 관리")).toBeTruthy();
  fireEvent.click(await action("구름#0003 운영진 회수"));
  await action("구름#0003 운영진 부여");
  await action("구름#0003 채널 담당 회수");
  const assignment = path + "/members/u_3/roles/" + first.role_id;
  expect(
    transport.mock.calls
      .filter(([, init]) => init?.method !== "GET")
      .map(([url, init]) => [url, init?.method]),
  ).toEqual([
    [assignment, "PUT"],
    [assignment, "DELETE"],
  ]);
});

test("삭제 권한을 잃으면 재조회 후 변경 버튼이 사라진다", async () => {
  setup()
    .mockResolvedValueOnce(Response.json(members))
    .mockResolvedValueOnce(Response.json(list))
    .mockResolvedValueOnce(
      Response.json({ code: "FORBIDDEN" }, { status: 403 }),
    )
    .mockResolvedValueOnce(
      Response.json({ ...members, can_assign_admin: false }),
    )
    .mockResolvedValueOnce(Response.json(list));
  render(<App />);
  fireEvent.click(await action("운영진 삭제"));
  await screen.findByRole("alert");
  expect(screen.queryByRole("button", { name: "운영진 삭제" })).toBeNull();
  expect(screen.queryByRole("button", { name: "역할 만들기" })).toBeNull();
});

test.each([false, true])(
  "기본 관리자의 메시지 관리는 위임 여부(%s)를 따른다",
  async (enabled) => {
    const roster = {
      ...members,
      members: members.members.map((m: { role: string }) =>
        m.role === "admin" ? { ...m, role_ids: [first.role_id] } : m,
      ),
    };
    setup()
      .mockResolvedValueOnce(Response.json(roster))
      .mockResolvedValueOnce(
        Response.json({
          ...list,
          roles: [{ ...first, manage_messages: enabled }, second],
        }),
      );
    render(<App />);
    const summary = await screen.findByText(/^관리자 · /);
    expect(summary.textContent?.includes("메시지 관리")).toBe(enabled);
  },
);

test.each([
  ["초대하기", "create_invites"],
  ["용어집 관리", "manage_glossary"],
  ["메시지 관리", "manage_messages"],
  ["메시지 고정", "pin_messages"],
])("%s만 켜면 그 권한만 보내고 역할에 표시한다", async (name, field) => {
  const updated = { ...first, [field]: true };
  const transport = setup()
    .mockResolvedValueOnce(Response.json(members))
    .mockResolvedValueOnce(Response.json(list))
    .mockResolvedValueOnce(Response.json(updated))
    .mockResolvedValueOnce(Response.json(members))
    .mockResolvedValueOnce(
      Response.json({ ...list, roles: [updated, second] }),
    );
  render(<App />);
  fireEvent.click(await action("운영진 수정"));
  fireEvent.click(screen.getByRole("checkbox", { name }));
  fireEvent.click(await action("저장"));
  await screen.findByText("멤버 관리 · " + name);
  expect(JSON.parse(String(transport.mock.calls[2][1]?.body))).toEqual({
    [field]: true,
  });
});

test("이름만 수정하면 이전 화면의 권한과 색상은 전송하지 않는다", async () => {
  const updated = { ...first, name: "부길드장", manage_members: false };
  const transport = setup()
    .mockResolvedValueOnce(Response.json(members))
    .mockResolvedValueOnce(Response.json(list))
    .mockResolvedValueOnce(Response.json(updated))
    .mockResolvedValueOnce(Response.json(members))
    .mockResolvedValueOnce(
      Response.json({ ...list, roles: [updated, second] }),
    );
  render(<App />);
  fireEvent.click(await action("운영진 수정"));
  fireEvent.change(screen.getByLabelText("역할 이름"), {
    target: { value: updated.name },
  });
  fireEvent.click(await action("저장"));
  await action("부길드장 수정");
  const [url, update] = transport.mock.calls[2];
  expect([url, update?.method]).toEqual([
    path + "/roles/" + first.role_id,
    "PATCH",
  ]);
  expect(JSON.parse(String(update?.body))).toEqual({ name: updated.name });
});
