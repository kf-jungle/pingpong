import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { App } from "../../App";
import { setGuest, setMember, useAccount } from "../account/account";
import * as accountApi from "../account/accountApi";
import * as roomApi from "../room/roomApi";
import { ApiError } from "../../shared/api/client";
import { useCategoryFolds } from "./categoryFolds";

const contract = (name: string) =>
  JSON.parse(
    readFileSync(
      resolve(process.cwd(), `../contracts/server/${name}.json`),
      "utf8",
    ),
  );
const listed = contract("list.response");
const detail = contract("detail.response");

/** 한 경로에 같은 답을 여러 번 줄 수 있게 요청마다 새 응답을 만든다. */
let answers: Record<string, () => Response>;
const calls: [string, unknown][] = [];

const member: accountApi.Member = {
  userId: "u_1",
  nickname: "민수",
  tag: "0427",
  email: null,
  hasPassword: false,
  speakLang: null,
  listenLang: null,
  aiProcessing: null,
};

function setup(path: string) {
  history.replaceState(null, "", path);
  vi.spyOn(accountApi, "fetchMe").mockResolvedValue(member);
  render(<App />);
}

beforeEach(() => {
  vi.stubEnv("DEV", false);
  vi.spyOn(roomApi, "currentRoomSession").mockResolvedValue({ state: "none" });
  answers = {
    "GET /servers": () => Response.json(listed),
    "GET /servers/s_1": () => Response.json(detail),
  };
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) => {
      const key = `${init?.method} ${String(url).replace("/api/v1", "")}`;
      if (init?.body) calls.push([key, JSON.parse(String(init.body))]);
      return (
        answers[key]?.() ??
        Response.json({ code: "INTERNAL_ERROR" }, { status: 500 })
      );
    }),
  );
});

afterEach(() => {
  cleanup();
  calls.length = 0;
  useCategoryFolds.setState({ folded: [] });
  setGuest();
  useAccount.setState({ status: "checking" }, true);
  history.replaceState(null, "", "/");
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const serverPage = "/screens/channel-text?server_id=s_1";
const channels = () => screen.findByRole("navigation", { name: "서버 채널" });
/** 맨 위 이름을 눌러 서버 목록을 연다. */
async function openMenu(name: string) {
  fireEvent.click(await screen.findByRole("button", { name }));
  return within(screen.getByRole("navigation", { name: "서버 전환" }));
}

test("홈에서 서버를 고르면 첫 글 채널이 열리고 왼쪽 메뉴가 그 서버의 채널로 바뀐다", async () => {
  setup("/screens/home");
  const servers = await openMenu("홈");
  fireEvent.click(await servers.findByRole("link", { name: "새벽 스쿼드" }));

  await screen.findByRole("heading", { name: "모집" });
  expect(location.search).toBe("?server_id=s_1&channel_id=c_1");
  expect(screen.queryByLabelText("메시지 입력")).toBeNull();
  expect(screen.queryByRole("navigation", { name: "서버 전환" })).toBeNull();
  expect(screen.queryByRole("link", { name: "대화 찾기" })).toBeNull();
  const menu = within(await channels());
  expect(menu.getAllByRole("link").map((link) => link.textContent)).toEqual([
    "공지",
    "모집",
    "음성 1",
  ]);
  expect(
    menu.getByRole("link", { name: "모집" }).getAttribute("aria-current"),
  ).toBe("page");

  // 접은 카테고리는 화면을 옮겨도 접혀 있다.
  fireEvent.click(menu.getByRole("button", { name: "배틀그라운드" }));
  fireEvent.click(menu.getByRole("link", { name: "공지" }));
  await screen.findByRole("heading", { name: "공지" });
  expect(
    within(await channels()).queryByRole("link", { name: "모집" }),
  ).toBeNull();

  const back = await openMenu("새벽 스쿼드");
  fireEvent.click(back.getByRole("link", { name: "홈 · 파티 찾기" }));
  await screen.findByRole("link", { name: "대화 찾기" });
  expect(screen.queryByRole("navigation", { name: "서버 채널" })).toBeNull();
});

test("서버 목록에서 지금 서버를 표시하고 다른 서버로 바꾼다", async () => {
  const other = { ...listed.items[0], server_id: "s_2", name: "길드 연합" };
  answers["GET /servers"] = () =>
    Response.json({ items: [...listed.items, other] });
  answers["GET /servers/s_2"] = () =>
    Response.json({ ...detail, server: other, categories: [], channels: [] });
  setup(serverPage);
  const servers = await openMenu("새벽 스쿼드");
  expect(
    servers
      .getByRole("link", { name: "새벽 스쿼드" })
      .getAttribute("aria-current"),
  ).toBe("true");
  fireEvent.click(servers.getByRole("link", { name: "길드 연합" }));
  await screen.findByRole("heading", { name: "길드 연합" });
  expect(
    screen.getByText("채널 옆의 +를 눌러 첫 채널을 만들어 보세요."),
  ).toBeTruthy();
  const menu = within(await channels());
  expect(menu.getByText("아직 채널이 없어요.")).toBeTruthy();
  expect(menu.queryByRole("link", { name: "공지" })).toBeNull();

  // 목록을 연 채 뒤로 가면 앞 서버로 돌아가고 목록은 닫힌다.
  await openMenu("길드 연합");
  history.back();
  await screen.findByRole("heading", { name: "모집" });
  expect(screen.queryByRole("navigation", { name: "서버 전환" })).toBeNull();
});

test("서버 목록은 Esc나 바깥을 누르면 닫힌다", async () => {
  setup("/screens/home");
  const closed = () =>
    expect(screen.queryByRole("navigation", { name: "서버 전환" })).toBeNull();
  await openMenu("홈");
  fireEvent.keyDown(window, { key: "Escape" });
  closed();
  expect(document.activeElement).toBe(
    screen.getByRole("button", { name: "홈" }),
  );
  await openMenu("홈");
  fireEvent.pointerDown(document.body);
  closed();
});

test("서버를 만들면 고른 템플릿을 보내고 새 서버를 연다", async () => {
  let created = false;
  answers["GET /servers"] = () =>
    Response.json(created ? listed : { items: [] });
  answers["POST /servers"] = () => {
    created = true;
    return Response.json(contract("create.response"), { status: 201 });
  };
  setup("/screens/home");
  const servers = await openMenu("홈");
  await servers.findByText("아직 서버가 없어요.");
  fireEvent.click(servers.getByRole("link", { name: "서버 만들기" }));
  const dialog = within(
    await screen.findByRole("dialog", { name: "새 서버 만들기" }),
  );
  const submit = dialog.getByRole("button", { name: "만들기" });
  fireEvent.click(submit);
  expect(dialog.getByText("서버 이름을 입력해 주세요.")).toBeTruthy();
  expect(calls).toEqual([]);
  fireEvent.change(dialog.getByLabelText("서버 이름"), {
    target: { value: "  새벽 스쿼드 " },
  });
  fireEvent.click(submit);
  fireEvent.click(submit);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  await within(await channels()).findByRole("link", { name: "공지" });
  await screen.findByRole("button", { name: "새벽 스쿼드" });
  // 두 번 눌러도 하나만 만든다.
  expect(calls).toEqual([["POST /servers", contract("create.request")]]);
});

test("소유자는 카테고리 옆에서 그 카테고리에 채널을 추가하고 바로 목록에서 본다", async () => {
  const added = contract("channel.response");
  let done = false;
  answers["GET /servers/s_1"] = () =>
    Response.json({
      ...detail,
      channels: done
        ? [...detail.channels, { ...added, channel_id: "c_9", name: "새 모집" }]
        : detail.channels,
    });
  answers["POST /servers/s_1/channels"] = () => {
    done = true;
    return Response.json(added, { status: 201 });
  };
  setup(serverPage);
  const menu = within(await channels());
  fireEvent.click(
    await menu.findByRole("button", { name: "배틀그라운드에 채널 추가" }),
  );
  const dialog = within(screen.getByRole("dialog", { name: "채널 추가" }));
  fireEvent.change(dialog.getByLabelText("채널 이름"), {
    target: { value: contract("channel.request").name },
  });
  fireEvent.click(dialog.getByRole("button", { name: "추가" }));
  await menu.findByRole("link", { name: "새 모집" });
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(calls).toEqual([
    ["POST /servers/s_1/channels", contract("channel.request")],
  ]);
});

test("만든 뒤 응답이 끊기면 목록을 새로 받고 먼저 확인하게 한다", async () => {
  let created = false;
  answers["GET /servers"] = () =>
    Response.json(created ? listed : { items: [] });
  answers["POST /servers"] = () => {
    created = true;
    throw new TypeError("Failed to fetch");
  };
  setup("/screens/server-create");
  const dialog = within(
    await screen.findByRole("dialog", { name: "새 서버 만들기" }),
  );
  fireEvent.change(dialog.getByLabelText("서버 이름"), {
    target: { value: "새벽 스쿼드" },
  });
  fireEvent.click(dialog.getByRole("button", { name: "만들기" }));
  await dialog.findByText(/다시 만들기 전에 창을 닫고 목록을 확인해 주세요/);
  fireEvent.click(dialog.getByRole("button", { name: "닫기" }));
  const servers = await openMenu("홈");
  await servers.findByRole("link", { name: "새벽 스쿼드" });
  expect(calls).toHaveLength(1);
});

test("보던 서버에서 채널을 만든 뒤 응답이 끊겨도 왼쪽 목록에 나타난다", async () => {
  const added = { ...detail.channels[0], channel_id: "c_9", name: "공략 공유" };
  answers["POST /servers/s_1/channels"] = () => {
    answers["GET /servers/s_1"] = () =>
      Response.json({ ...detail, channels: [...detail.channels, added] });
    throw new TypeError("Failed to fetch");
  };
  setup(serverPage);
  const menu = within(await channels());
  fireEvent.click(await menu.findByRole("button", { name: "채널 추가" }));
  const dialog = within(screen.getByRole("dialog", { name: "채널 추가" }));
  fireEvent.change(dialog.getByLabelText("채널 이름"), {
    target: { value: "공략 공유" },
  });
  fireEvent.click(dialog.getByRole("button", { name: "추가" }));
  await dialog.findByText(/만들어졌는지 확인하지 못했어요/);
  await menu.findByText("공략 공유");
});

test("카테고리를 고르면 카테고리로 보내고, 실패하면 입력을 남긴 채 이유를 알린다", async () => {
  answers["POST /servers/s_1/categories"] = () =>
    Response.json({ code: "FORBIDDEN" }, { status: 403 });
  setup(serverPage);
  const menu = within(await channels());
  fireEvent.click(await menu.findByRole("button", { name: "채널 추가" }));
  const dialog = within(screen.getByRole("dialog", { name: "채널 추가" }));
  fireEvent.click(dialog.getByRole("radio", { name: "카테고리" }));
  expect(dialog.queryByRole("combobox")).toBeNull();
  const input = dialog.getByLabelText<HTMLInputElement>("카테고리 이름");
  fireEvent.change(input, { target: { value: "배틀그라운드" } });
  fireEvent.click(dialog.getByRole("button", { name: "추가" }));
  await dialog.findByText("이 서버에서 할 수 없는 작업이에요.");
  expect(input.value).toBe("배틀그라운드");
  expect(calls).toEqual([
    ["POST /servers/s_1/categories", contract("category.request")],
  ]);
});

test("만들 권한이 없는 멤버에게는 추가 버튼을 보이지 않는다", async () => {
  answers["GET /servers/s_1"] = () =>
    Response.json({ ...detail, can_create_channel: false });
  setup(serverPage);
  const menu = within(await channels());
  await menu.findByRole("link", { name: "모집" });
  expect(menu.queryByRole("button", { name: /채널 추가/ })).toBeNull();
});

test("서버 목록을 불러오지 못하면 다시 시도할 수 있다", async () => {
  delete answers["GET /servers"];
  setup("/screens/home");
  const servers = await openMenu("홈");
  const retry = await servers.findByRole("button", { name: "다시 시도" });
  answers["GET /servers"] = () => Response.json(listed);
  fireEvent.click(retry);
  await servers.findByRole("link", { name: "새벽 스쿼드" });
});

test("서버 목록을 불러오지 못해도 보고 있는 서버의 이름은 보인다", async () => {
  delete answers["GET /servers"];
  setup(serverPage);
  await screen.findByRole("button", { name: "새벽 스쿼드" });
});

test("서버 만들기 창을 연 채 회원이 바뀌면 적은 내용을 지운다", async () => {
  setup("/screens/server-create");
  const name = () => screen.getByLabelText<HTMLInputElement>("서버 이름");
  await screen.findByRole("dialog", { name: "새 서버 만들기" });
  fireEvent.change(name(), { target: { value: "앞 회원의 서버" } });
  act(() => setMember({ ...member, userId: "u_2" }));
  expect(name().value).toBe("");
});

test("다른 회원으로 바뀌면 닉네임과 번호가 같아도 앞 회원의 서버를 바로 숨긴다", async () => {
  setup(serverPage);
  const servers = await openMenu("새벽 스쿼드");
  const menu = within(await channels());
  await menu.findByRole("link", { name: "공지" });
  vi.mocked(fetch).mockImplementation(() => new Promise(() => {}));
  // 다른 탭에서 계정을 바꾸면 이 탭의 화면은 그대로 있고 회원만 바뀐다.
  act(() => setMember({ ...member, userId: "u_2" }));
  expect(menu.getByText("불러오는 중…")).toBeTruthy();
  expect(menu.queryByRole("link", { name: "공지" })).toBeNull();
  expect(servers.getByText("불러오는 중…")).toBeTruthy();
  expect(screen.queryByText("새벽 스쿼드")).toBeNull();
});

test("보던 서버에서 권한을 잃으면 채널과 추가 버튼을 숨긴다", async () => {
  setup("/screens/channel-text?server_id=s_1&channel_id=c_1");
  const menu = within(await channels());
  await menu.findByRole("link", { name: "모집" });
  fireEvent.click(menu.getByRole("button", { name: "채널 추가" }));
  await screen.findByRole("dialog", { name: "채널 추가" });
  answers["GET /servers/s_1"] = () =>
    Response.json({ code: "FORBIDDEN" }, { status: 403 });
  fireEvent(window, new Event("visibilitychange"));
  await menu.findByText(/이 서버를 볼 수 없어요/);
  expect(menu.queryByRole("link", { name: "모집" })).toBeNull();
  expect(menu.queryByRole("button", { name: /채널 추가/ })).toBeNull();
  expect(screen.getByText("채널을 찾을 수 없어요.")).toBeTruthy();

  // 다시 시도하다 연결이 끊겨도 숨긴 채널이 돌아오지 않는다.
  const before = vi.mocked(fetch).mock.calls.length;
  delete answers["GET /servers/s_1"];
  fireEvent.click(menu.getByRole("button", { name: "다시 시도" }));
  await waitFor(() =>
    expect(vi.mocked(fetch).mock.calls.length).toBeGreaterThan(before),
  );
  await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
  expect(menu.getByText(/이 서버를 볼 수 없어요/)).toBeTruthy();
  expect(menu.queryByRole("link", { name: "모집" })).toBeNull();

  answers["GET /servers/s_1"] = () =>
    Response.json({ ...detail, can_create_channel: false });
  fireEvent.click(menu.getByRole("button", { name: "다시 시도" }));
  await menu.findByRole("link", { name: "모집" });
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("만드는 동안에는 창을 닫지 못하고 다른 화면으로 가면 홈으로 끌려오지 않는다", async () => {
  let finish = () => {};
  const waiting = new Promise<void>((resolve) => (finish = resolve));
  const reply = vi.mocked(fetch).getMockImplementation()!;
  vi.mocked(fetch).mockImplementation(async (url, init) => {
    if (init?.method === "POST") await waiting;
    return reply(url, init);
  });
  answers["POST /servers"] = () =>
    Response.json(contract("create.response"), { status: 201 });
  setup("/screens/friends");
  fireEvent.click(await screen.findByRole("link", { name: "서버 만들기" }));
  const dialog = within(
    await screen.findByRole("dialog", { name: "새 서버 만들기" }),
  );
  fireEvent.change(dialog.getByLabelText("서버 이름"), {
    target: { value: "새벽 스쿼드" },
  });
  fireEvent.click(dialog.getByRole("button", { name: "만들기" }));
  await dialog.findByRole("button", { name: "만드는 중…" });
  fireEvent.click(dialog.getByRole("button", { name: "닫기" }));
  expect(location.pathname).toBe("/screens/server-create");
  history.back();
  await screen.findByRole("heading", { name: "친구" });
  finish();
  await waitFor(() => expect(calls).toHaveLength(1));
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(location.pathname).toBe("/screens/friends");
});

test("볼 수 없거나 사라진 채널 주소는 찾을 수 없다고 알린다", async () => {
  setup("/screens/channel-text?server_id=s_1&channel_id=c_absent");
  await screen.findByText("채널을 찾을 수 없어요.");
});

test("마지막 채널이 사라진 주소를 새 서버처럼 안내하지 않는다", async () => {
  answers["GET /servers/s_1"] = () =>
    Response.json({ ...detail, channels: [] });
  setup("/screens/channel-text?server_id=s_1&channel_id=c_absent");
  await within(await channels()).findByRole("button", { name: "채널 추가" });
  expect(screen.getByText("채널을 찾을 수 없어요.")).toBeTruthy();
});

test("게스트가 채널 주소를 열면 로그인하게 한다", async () => {
  vi.spyOn(accountApi, "fetchMe").mockRejectedValue(
    new ApiError("LOGIN_REQUIRED", 401),
  );
  history.replaceState(
    null,
    "",
    "/screens/channel-text?server_id=s_1&channel_id=c_1",
  );
  render(<App />);
  const link = await screen.findByRole("link", {
    name: "로그인하면 채널을 볼 수 있어요.",
  });
  expect(link.getAttribute("href")).toBe("/screens/login");
  expect(fetch).not.toHaveBeenCalled();
});

test("게스트에게는 서버 전환 메뉴를 보이지 않고 서버를 만들려면 로그인하게 한다", async () => {
  vi.spyOn(accountApi, "fetchMe").mockRejectedValue(
    new ApiError("LOGIN_REQUIRED", 401),
  );
  history.replaceState(null, "", "/screens/server-create");
  render(<App />);
  const dialog = within(
    await screen.findByRole("dialog", { name: "새 서버 만들기" }),
  );
  expect(
    dialog.getByRole("link", { name: "로그인하기" }).getAttribute("href"),
  ).toBe("/screens/login");
  expect(screen.queryByRole("button", { name: "홈" })).toBeNull();
  expect(fetch).not.toHaveBeenCalled();
});
