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
import { ApiError } from "../../shared/api/client";
import { setGuest, useAccount } from "../account/account";
import * as accountApi from "../account/accountApi";
import * as roomApi from "../room/roomApi";

const contract = (name: string) =>
  JSON.parse(
    readFileSync(
      resolve(process.cwd(), `../contracts/server/${name}.json`),
      "utf8",
    ),
  );
const fail = (code: string, status: number) => () =>
  Response.json({ code }, { status });
const detail = contract("detail.response");
// 규칙이 없는 서버는 지금까지처럼 한 번만 묻고 들어간다.
const discovered = {
  items: contract("discover.response").items.map((server: object) => ({
    ...server,
    rules: null,
    rules_version: 0,
  })),
};

let answers: Record<string, () => Response | Promise<Response>>;
const calls: [string, unknown][] = [];

function setup(path: string, userId: string | null = "u_1") {
  history.replaceState(null, "", path);
  const me = vi.spyOn(accountApi, "fetchMe");
  if (userId === null)
    me.mockRejectedValue(new ApiError("LOGIN_REQUIRED", 401));
  else
    me.mockResolvedValue({
      userId,
      nickname: "민수",
      tag: "0427",
      email: null,
      hasPassword: false,
      speakLang: null,
      listenLang: null,
      aiProcessing: null,
    });
  render(<App />);
}

beforeEach(() => {
  vi.stubEnv("DEV", false);
  vi.spyOn(roomApi, "currentRoomSession").mockResolvedValue({ state: "none" });
  answers = {
    "GET /servers": () => Response.json(contract("list.response")),
    "GET /servers/s_1": () => Response.json(detail),
    "GET /discover/servers": () => Response.json(discovered),
    "GET /me/notification-settings": () =>
      Response.json({
        user_id: "u_1",
        mode: "ALL",
        mentions: true,
        allow_mentions_when_muted: false,
        targets: [],
      }),
  };
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) => {
      const path = decodeURIComponent(String(url).replace("/api/v1", ""));
      const key = `${init?.method} ${path}`;
      if (init?.method !== "GET" || path.startsWith("/discover"))
        calls.push([key, init?.body ? JSON.parse(String(init.body)) : null]);
      return (answers[key] ?? fail("INTERNAL_ERROR", 500))();
    }),
  );
});

afterEach(async () => {
  cleanup();
  Reflect.deleteProperty(Element.prototype, "scrollIntoView");
  // 화면을 닫으면 지우는 캐시(gcTime 0)가 다음 시험에 남지 않게 한다.
  await new Promise((resolve) => setTimeout(resolve));
  calls.length = 0;
  setGuest();
  useAccount.setState({ status: "checking" }, true);
  history.replaceState(null, "", "/");
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const explore = "/screens/explore";
const cards = async () =>
  within(await screen.findByRole("list", { name: "공개 서버" })).findAllByRole(
    "listitem",
  );

test("공개 서버의 공식 표시, 언어, 인원을 보여 주고 이미 들어간 서버는 연다", async () => {
  setup(explore);
  const [official, mine, ...rest] = await cards();
  expect(rest).toEqual([]);
  for (const text of ["공식", "배틀그라운드", "멤버 3명", "한국어", "English"])
    expect(within(official).getByText(text)).toBeTruthy();
  expect(
    within(official).getByRole("button", {
      name: "배틀그라운드 공식 참여하기",
    }),
  ).toBeTruthy();

  expect(within(mine).queryByText("공식")).toBeNull();
  const open = within(mine).getByRole("link", {
    name: "새벽 스쿼드 열기",
  });
  expect(open.getAttribute("href")).toContain("server_id=s_1");
  expect(within(mine).queryByRole("button")).toBeNull();
});

test("내 서버 목록을 받지 못하면 이미 들어간 서버를 모른다고 알리고 다시 받는다", async () => {
  const listed = answers["GET /servers"];
  answers["GET /servers"] = fail("INTERNAL_ERROR", 500);
  setup(explore);
  expect(await cards()).toHaveLength(2);
  expect(screen.queryByRole("link", { name: "새벽 스쿼드 열기" })).toBeNull();
  const notice = screen.getByText(/이미 들어간 서버를 구분하지 못했어요/);
  answers["GET /servers"] = listed;
  fireEvent.click(
    within(notice.parentElement!).getByRole("button", { name: /다시/ }),
  );
  await screen.findByRole("link", { name: "새벽 스쿼드 열기" });
  expect(screen.queryByText(/구분하지 못했어요/)).toBeNull();
});

test("이름, 게임, 공식 여부를 함께 보내 찾는다", async () => {
  const empty = () => Response.json({ items: [] });
  answers["GET /discover/servers?q=스쿼드"] = empty;
  answers["GET /discover/servers?q=스쿼드&game=pubg"] = empty;
  answers["GET /discover/servers?q=스쿼드&game=pubg&official=true"] = empty;
  setup(explore);
  await cards();
  fireEvent.change(screen.getByLabelText("서버 이름"), {
    target: { value: " 스쿼드 " },
  });
  fireEvent.click(screen.getByRole("button", { name: "찾기" }));
  await screen.findByText("조건에 맞는 공개 서버가 없어요.");
  const tab = screen.getByRole("button", { name: "배틀그라운드" });
  fireEvent.click(tab);
  expect(tab.getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(screen.getByLabelText("공식 서버만"));
  await waitFor(() =>
    expect(calls.at(-1)).toEqual([
      "GET /discover/servers?q=스쿼드&game=pubg&official=true",
      null,
    ]),
  );
});

test("확인한 뒤 가입하고 새 서버를 연다", async () => {
  const joined = { ...contract("join.response"), server_id: "s_2" };
  answers["POST /servers/s_2/join"] = () =>
    Response.json(joined, { status: 201 });
  answers["GET /servers/s_2"] = () =>
    Response.json({ ...detail, server: joined });
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
  setup(explore, "u_5");
  const join = await screen.findByRole("button", {
    name: "배틀그라운드 공식 참여하기",
  });
  calls.length = 0;
  fireEvent.click(join);
  expect(confirm.mock.calls[0][0]).toContain(
    "나중에 멤버 관리에서 서버를 나갈 수 있어요.",
  );
  expect(calls).toEqual([]);

  confirm.mockReturnValue(true);
  fireEvent.click(join);
  await waitFor(() => expect(location.search).toContain("server_id=s_2"));
  // 확인 창을 본 회원을 함께 보낸다.
  expect(calls).toEqual([
    ["POST /servers/s_2/join", { expected_user_id: "u_5" }],
  ]);
});

// 가입한 뒤의 서버 목록이 늦게 도착해 다음 시험에 남지 않도록 회원을 나눈다.
test.each([
  ["응답 전", "u_6"],
  ["응답 후", "u_7"],
])(
  "차단 %s에 도착한 이전 명단으로 열기를 표시하지 않고 차단 해제 후 재시도한다",
  async (order, userId) => {
    const list = "GET /servers";
    const join = "POST /servers/s_2/join";
    answers[list] = fail("INTERNAL_ERROR", 500);
    let rejectJoin!: (response: Response) => void;
    answers[join] = () => new Promise((resolve) => (rejectJoin = resolve));
    vi.spyOn(window, "confirm").mockReturnValue(true);
    setup(explore, userId);
    const notice =
      await screen.findByText(/이미 들어간 서버를 구분하지 못했어요/);
    let finish!: (response: Response) => void;
    answers[list] = () => new Promise((resolve) => (finish = resolve));
    fireEvent.click(
      within(notice.parentElement!).getByRole("button", { name: /다시/ }),
    );
    const enter = () =>
      screen.getByRole("button", { name: "배틀그라운드 공식 참여하기" });
    fireEvent.click(enter());
    const blocked = "이 서버에서 차단되어 들어갈 수 없어요.";
    await waitFor(() => expect(rejectJoin).toBeDefined());
    const deny = async () => {
      rejectJoin(Response.json({ code: "SERVER_BANNED" }, { status: 403 }));
      await screen.findByText(blocked);
    };
    if (order === "응답 후") await deny();
    const { items } = contract("list.response");
    const stale = { ...items[0], server_id: "s_2" };
    finish(Response.json({ items: [...items, stale] }));
    await screen.findByRole("link", { name: "새벽 스쿼드 열기" });
    if (order === "응답 전") {
      expect(
        screen.queryByRole("link", { name: "배틀그라운드 공식 열기" }),
      ).toBeNull();
      await deny();
    }
    expect(screen.getByText(blocked)).toBeTruthy();
    expect(screen.queryByText(/로그인한 계정이 바뀌었어요/)).toBeNull();
    expect(screen.queryByText(/서버에 들어갔어요/)).toBeNull();
    expect(
      screen.queryByRole("link", { name: "배틀그라운드 공식 열기" }),
    ).toBeNull();
    expect(location.pathname).toBe(explore);

    const joined = { ...contract("join.response"), server_id: "s_2" };
    answers[list] = () => Response.json({ items: [...items, stale] });
    answers[join] = () => Response.json(joined, { status: 201 });
    answers["GET /servers/s_2"] = () =>
      Response.json({ ...detail, server: joined });
    fireEvent.click(enter());
    await waitFor(() => expect(location.search).toContain("server_id=s_2"));
    expect(calls.filter(([key]) => key === join)).toHaveLength(2);
  },
);

test("다른 탭에서 계정이 바뀌어 거절되면 이유를 알린다", async () => {
  answers["POST /servers/s_2/join"] = fail("FORBIDDEN", 403);
  vi.spyOn(window, "confirm").mockReturnValue(true);
  setup(explore);
  fireEvent.click(
    await screen.findByRole("button", { name: "배틀그라운드 공식 참여하기" }),
  );
  await screen.findByText(/로그인한 계정이 바뀌었어요/);
  expect(location.pathname).toBe(explore);
});

test("가입한 뒤 응답만 끊기면 내 서버와 알림 설정을 다시 받아 바로 열 수 있게 한다", async () => {
  const settings = vi.fn(answers["GET /me/notification-settings"]);
  answers["GET /me/notification-settings"] = settings;
  answers["POST /servers/s_2/join"] = () => {
    const { items } = contract("list.response");
    answers["GET /servers"] = () =>
      Response.json({ items: [...items, { ...items[0], server_id: "s_2" }] });
    settings.mockClear();
    throw new TypeError("Failed to fetch");
  };
  vi.spyOn(window, "confirm").mockReturnValue(true);
  setup(explore);
  fireEvent.click(
    await screen.findByRole("button", { name: "배틀그라운드 공식 참여하기" }),
  );
  await screen.findByRole("link", { name: "배틀그라운드 공식 열기" });
  await screen.findByText(/서버에 들어갔어요/);
  expect(screen.queryByText(/서버에 연결할 수 없어요/)).toBeNull();
  expect(settings).toHaveBeenCalled();
});

test("가입한 서버가 목록에서 사라져도 안내에서 바로 연다", async () => {
  const shown: string[] = [];
  Element.prototype.scrollIntoView = function () {
    shown.push(this.textContent);
  };
  let confirm!: () => void;
  const failed = new Promise<void>((resolve) => (confirm = resolve));
  answers["POST /servers/s_2/join"] = () => {
    const { items } = contract("list.response");
    answers["GET /servers"] = async () => {
      await failed;
      return Response.json({
        items: [...items, { ...items[0], server_id: "s_2" }],
      });
    };
    answers["GET /discover/servers"] = () => Response.json({ items: [] });
    throw new TypeError("Failed to fetch");
  };
  vi.spyOn(window, "confirm").mockReturnValue(true);
  setup(explore);
  fireEvent.click(
    await screen.findByRole("button", { name: "배틀그라운드 공식 참여하기" }),
  );
  await screen.findByText("아직 공개 서버가 없어요.");
  await screen.findByText(/서버에 연결할 수 없어요/);
  confirm();
  const link = await screen.findByRole("link", { name: "서버 열기" });
  // 실패로 알렸다가 가입을 확인한 안내로 바뀌어도 다시 보이게 한다.
  expect(shown.at(-1)).toContain("서버에 들어갔어요");
  fireEvent.click(link);
  expect(location.search).toContain("server_id=s_2");
});

test("가입하는 동안 찾는 조건을 바꿀 수 없고 끝나면 새 서버로 간다", async () => {
  const joined = { ...contract("join.response"), server_id: "s_2" };
  let finish!: (response: Response) => void;
  answers["POST /servers/s_2/join"] = () =>
    new Promise((resolve) => (finish = resolve));
  answers["GET /servers/s_2"] = () =>
    Response.json({ ...detail, server: joined });
  vi.spyOn(window, "confirm").mockReturnValue(true);
  setup(explore);
  fireEvent.click(
    await screen.findByRole("button", { name: "배틀그라운드 공식 참여하기" }),
  );
  await screen.findByText("들어가는 중…");
  for (const control of [
    screen.getByRole("button", { name: "찾기" }),
    screen.getByRole("button", { name: "배틀그라운드" }),
    screen.getByLabelText("공식 서버만"),
  ])
    expect((control as HTMLButtonElement).disabled).toBe(true);
  finish(Response.json(joined, { status: 201 }));
  await waitFor(() => expect(location.search).toContain("server_id=s_2"));
});

test("규칙이 있는 서버는 동의해야 들어가고, 읽는 사이 바뀌면 새 규칙에 다시 동의받는다", async () => {
  const [server, other] = contract("discover.response").items;
  const changed = { ...server, rules: "새로 바뀐 규칙", rules_version: 3 };
  const joined = { ...contract("join.response"), server_id: "s_2" };
  answers["GET /discover/servers"] = () =>
    Response.json({ items: [server, other] });
  answers["GET /servers/s_2"] = () =>
    Response.json({ ...detail, server: joined });
  answers["POST /servers/s_2/join"] = () => {
    answers["GET /discover/servers"] = () =>
      Response.json({ items: [changed, other] });
    answers["POST /servers/s_2/join"] = () =>
      Response.json(joined, { status: 201 });
    return fail("SERVER_RULES_NOT_AGREED", 409)();
  };
  const confirm = vi.spyOn(window, "confirm");
  setup(explore, "u_5");
  const open = await screen.findByRole("button", {
    name: server.name + " 참여하기",
  });
  calls.length = 0;
  fireEvent.click(open);
  const dialog = within(
    await screen.findByRole("dialog", { name: server.name }),
  );
  dialog.getByText(server.rules);
  dialog.getByText(/멤버 관리에서 서버를 나갈 수 있어요/);
  const agree = dialog.getByRole<HTMLInputElement>("checkbox");
  const join = dialog.getByRole<HTMLButtonElement>("button", {
    name: "서버에 들어가기",
  });
  expect(join.disabled).toBe(true);
  fireEvent.click(agree);
  fireEvent.click(join);

  await dialog.findByText("새로 바뀐 규칙");
  dialog.getByText(/다시 읽고 동의해 주세요/);
  expect(agree.checked).toBe(false);
  expect(join.disabled).toBe(true);
  fireEvent.click(agree);
  await waitFor(() => expect(dialog.queryByRole("alert")).toBeNull());
  fireEvent.click(join);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(location.search).toContain("server_id=s_2");
  expect(confirm).not.toHaveBeenCalled();
  expect(calls.filter(([key]) => key.startsWith("POST"))).toEqual([
    ["POST /servers/s_2/join", contract("join.request")],
    [
      "POST /servers/s_2/join",
      { ...contract("join.request"), rules_version: 3 },
    ],
  ]);
});

test("서버에 들어가는 동안에는 규칙 창을 닫을 수 없다", async () => {
  const [server] = contract("discover.response").items;
  let finish!: (response: Response) => void;
  answers["GET /discover/servers"] = () => Response.json({ items: [server] });
  answers["POST /servers/s_2/join"] = () =>
    new Promise((resolve) => (finish = resolve));
  setup(explore, "u_5");
  fireEvent.click(
    await screen.findByRole("button", { name: server.name + " 참여하기" }),
  );
  const box = await screen.findByRole("dialog", { name: server.name });
  const dialog = within(box);
  fireEvent.click(dialog.getByRole("checkbox"));
  fireEvent.click(dialog.getByRole("button", { name: "서버에 들어가기" }));
  await dialog.findByText("들어가는 중…");

  // 닫으면 들어갔는지 볼 수 없다. Esc는 브라우저가 cancel 이벤트로 알린다.
  const esc = () => fireEvent(box, new Event("cancel", { cancelable: true }));
  expect(esc()).toBe(false);
  fireEvent.click(dialog.getByRole("button", { name: "닫기" }));
  expect(screen.getByRole("dialog")).toBe(box);

  finish(fail("INTERNAL_ERROR", 500)());
  await dialog.findByRole("alert");
  esc();
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

test("규칙을 읽던 서버가 목록에서 빠졌다 돌아와도 규칙 창이 저절로 다시 열리지 않는다", async () => {
  const [server, other] = contract("discover.response").items;
  const list = (items: unknown[]) => () => Response.json({ items });
  answers["GET /discover/servers"] = list([server, other]);
  answers["POST /servers/s_2/join"] = () => {
    answers["GET /discover/servers"] = list([other]);
    return fail("NOT_FOUND", 404)();
  };
  setup(explore);
  const name = { name: server.name + " 참여하기" };
  fireEvent.click(await screen.findByRole("button", name));
  const dialog = within(await screen.findByRole("dialog"));
  fireEvent.click(dialog.getByRole("checkbox"));
  fireEvent.click(dialog.getByRole("button", { name: "서버에 들어가기" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  await screen.findByText(/이제 공개하지 않는 서버예요/);

  answers["GET /discover/servers"] = list([server, other]);
  fireEvent.click(screen.getByRole("button", { name: "찾기" }));
  await screen.findByRole("button", name);
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("규칙에 동의하고 들어간 뒤 응답과 목록이 모두 끊겨도 창을 닫고 바로 열 수 있게 한다", async () => {
  const { items } = contract("discover.response");
  answers["GET /discover/servers"] = () => Response.json({ items });
  answers["POST /servers/s_2/join"] = () => {
    const { items } = contract("list.response");
    answers["GET /servers"] = () =>
      Response.json({ items: [...items, { ...items[0], server_id: "s_2" }] });
    answers["GET /discover/servers"] = fail("INTERNAL_ERROR", 500);
    throw new TypeError("Failed to fetch");
  };
  setup(explore);
  fireEvent.click(
    await screen.findByRole("button", { name: items[0].name + " 참여하기" }),
  );
  const dialog = within(await screen.findByRole("dialog"));
  fireEvent.click(dialog.getByRole("checkbox"));
  fireEvent.click(dialog.getByRole("button", { name: "서버에 들어가기" }));
  await screen.findByText(/서버에 들어갔어요/);
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.click(screen.getByRole("link", { name: "서버 열기" }));
  expect(location.search).toContain("server_id=s_2");
});

test("같은 조건으로 다시 찾으면 목록을 새로 받는다", async () => {
  setup(explore);
  expect(await cards()).toHaveLength(2);
  answers["GET /discover/servers"] = () =>
    Response.json({ items: discovered.items.slice(0, 1) });
  fireEvent.click(screen.getByRole("button", { name: "찾기" }));
  await waitFor(async () => expect(await cards()).toHaveLength(1));
});

test("그사이 비공개로 바뀐 서버는 이유를 알리고 목록에서 뺀다", async () => {
  // 아래쪽 카드를 눌러도 목록 위의 안내가 보이게 한다.
  const shown: string[] = [];
  Element.prototype.scrollIntoView = function () {
    shown.push(this.textContent);
  };
  answers["POST /servers/s_2/join"] = () => {
    answers["GET /discover/servers"] = () =>
      Response.json({ items: discovered.items.slice(1) });
    return fail("NOT_FOUND", 404)();
  };
  vi.spyOn(window, "confirm").mockReturnValue(true);
  setup(explore);
  fireEvent.click(
    await screen.findByRole("button", { name: "배틀그라운드 공식 참여하기" }),
  );
  await screen.findByText(/이제 공개하지 않는 서버예요/);
  await waitFor(async () => expect(await cards()).toHaveLength(1));
  expect(location.pathname).toBe(explore);
  expect(shown).toEqual([expect.stringContaining("이제 공개하지 않는 서버")]);
});

test("로그인하지 않으면 공개 서버를 찾지 않는다", async () => {
  setup(explore, null);
  await screen.findByText("로그인하면 공개 서버를 찾을 수 있어요.");
  expect(calls).toEqual([]);
});

const options = "/screens/server-options?server_id=s_1";

test("소유자는 바꾼 값만 저장하고 공개하기 전에 누가 무엇을 볼 수 있는지 읽는다", async () => {
  const saved = contract("update.response");
  answers["PATCH /servers/s_1"] = () => {
    answers["GET /servers/s_1"] = () =>
      Response.json({ ...detail, server: saved });
    return Response.json(saved);
  };
  setup(options);
  const form = within(await screen.findByRole("form", { name: "서버 설정" }));
  const save = form.getByRole<HTMLButtonElement>("button", { name: "저장" });
  expect(save.disabled).toBe(true);
  expect(
    form.getByRole<HTMLInputElement>("radio", { name: "비공개" }).checked,
  ).toBe(true);

  fireEvent.change(form.getByLabelText("대표 게임"), {
    target: { value: "pubg" },
  });
  fireEvent.click(form.getByRole("radio", { name: "공개" }));
  form.getByText(/지금까지 나눈 대화도 볼 수 있어요/);
  // 지금 누구나 초대할 수 있는 서버다. 막으면 다른 멤버의 링크가 멈춘다고 먼저 알린다.
  form.getByText(/멤버라면 누구나/);
  fireEvent.click(form.getByRole("radio", { name: "정해진 사람만" }));
  form.getByText(/다른 멤버가 만든 링크는 멈춰요/);
  fireEvent.click(save);
  await form.findByText("저장했어요.");
  // 바꾸지 않은 이름은 보내지 않는다.
  expect(calls).toEqual([
    [
      "PATCH /servers/s_1",
      { game: "pubg", visibility: "public", members_can_invite: false },
    ],
  ]);
  expect(
    form.getByRole<HTMLInputElement>("radio", { name: "공개" }).checked,
  ).toBe(true);
  expect(save.disabled).toBe(true);
});

test("골랐다가 되돌린 값은 다른 창에서 바꾼 공개 여부를 덮어쓰지 않는다", async () => {
  const open = contract("update.response");
  answers["GET /servers/s_1"] = () =>
    Response.json({ ...detail, server: open });
  answers["PATCH /servers/s_1"] = fail("INTERNAL_ERROR", 500);
  setup(options);
  const form = within(await screen.findByRole("form", { name: "서버 설정" }));
  const choice = (name: string) =>
    form.getByRole<HTMLInputElement>("radio", { name });
  fireEvent.click(choice("비공개"));
  fireEvent.click(choice("공개"));

  // 다른 창에서 비공개로 저장한 뒤 이 창으로 돌아온다.
  answers["GET /servers/s_1"] = () =>
    Response.json({ ...detail, server: { ...open, visibility: "private" } });
  document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));
  await waitFor(() => expect(choice("비공개").checked).toBe(true));
  fireEvent.change(form.getByLabelText("서버 이름"), {
    target: { value: "아침 스쿼드" },
  });
  fireEvent.click(form.getByRole("button", { name: "저장" }));
  await form.findByRole("alert");
  expect(calls).toEqual([["PATCH /servers/s_1", { name: "아침 스쿼드" }]]);
});

test("저장된 뒤 응답만 끊겨도 나중에 다른 창에서 바꾼 값을 덮어쓰지 않는다", async () => {
  const before = { ...contract("update.response"), visibility: "private" };
  const now = (server: object) => {
    answers["GET /servers/s_1"] = () => Response.json({ ...detail, server });
  };
  now(before);
  // 서버에는 저장됐지만 답을 받지 못했다.
  answers["PATCH /servers/s_1"] = () => {
    now({ ...before, name: "아침 스쿼드", visibility: "public" });
    return fail("INTERNAL_ERROR", 500)();
  };
  setup(options);
  const form = within(await screen.findByRole("form", { name: "서버 설정" }));
  const choice = (name: string) =>
    form.getByRole<HTMLInputElement>("radio", { name });
  const field = form.getByLabelText<HTMLInputElement>("서버 이름");
  const save = form.getByRole<HTMLButtonElement>("button", { name: "저장" });
  fireEvent.change(field, { target: { value: "아침 스쿼드 " } });
  fireEvent.click(choice("공개"));
  fireEvent.click(save);
  await form.findByRole("alert");
  await waitFor(() => expect(save.disabled).toBe(true));

  // 다른 창에서 이름과 공개 여부를 바꾼 뒤 이 창으로 돌아온다.
  now({ ...before, name: "저녁 스쿼드" });
  document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));
  await waitFor(() => expect(choice("비공개").checked).toBe(true));
  expect(field.value).toBe("저녁 스쿼드");
  expect(save.disabled).toBe(true);
});

test("저장한 뒤 목록을 다시 받지 못해도 메뉴에 새 이름이 보인다", async () => {
  const saved = { ...contract("update.response"), name: "아침 스쿼드" };
  answers["PATCH /servers/s_1"] = () => {
    answers["GET /servers"] = fail("INTERNAL_ERROR", 500);
    answers["GET /servers/s_1"] = fail("INTERNAL_ERROR", 500);
    return Response.json(saved);
  };
  setup(options);
  const form = within(await screen.findByRole("form", { name: "서버 설정" }));
  fireEvent.click(await screen.findByRole("button", { name: /새벽 스쿼드/ }));
  const menu = within(
    await screen.findByRole("navigation", { name: "서버 전환" }),
  );
  await menu.findByRole("link", { name: "새벽 스쿼드" });
  fireEvent.change(form.getByLabelText("서버 이름"), {
    target: { value: "아침 스쿼드" },
  });
  fireEvent.click(form.getByRole("button", { name: "저장" }));
  await form.findByText("저장했어요.");
  expect(menu.getByRole("link", { name: "아침 스쿼드" })).toBeTruthy();
});

test("저장하지 못하면 고친 값을 그대로 두고 대표 게임은 null로 지운다", async () => {
  answers["GET /servers/s_1"] = () =>
    Response.json({ ...detail, server: contract("update.response") });
  answers["PATCH /servers/s_1"] = fail("INTERNAL_ERROR", 500);
  setup(options);
  const form = within(await screen.findByRole("form", { name: "서버 설정" }));
  fireEvent.change(form.getByLabelText("대표 게임"), { target: { value: "" } });
  fireEvent.click(form.getByRole("button", { name: "저장" }));
  await form.findByRole("alert");
  expect(calls).toEqual([["PATCH /servers/s_1", { game: null }]]);
  expect(form.getByLabelText<HTMLSelectElement>("대표 게임").value).toBe("");
  expect(
    form.getByRole<HTMLButtonElement>("button", { name: "저장" }).disabled,
  ).toBe(false);
});

test("소유자는 서버를 복사해 새 서버를 열고, 두 번 눌러도 하나만 만든다", async () => {
  const copied = contract("clone.response");
  answers["POST /servers/s_1/clone"] = () => {
    answers["GET /servers"] = () =>
      Response.json({ items: [...contract("list.response").items, copied] });
    answers["GET /servers/s_3"] = () =>
      Response.json({ ...detail, server: copied });
    return Response.json(copied, { status: 201 });
  };
  setup(options);
  const section = within(
    await screen.findByRole("region", { name: "서버 복사" }),
  );
  section.getByText(/대화, 멤버, 초대 링크, 역할은 복사하지 않아요/);
  fireEvent.click(
    section.getByRole("button", { name: "이 구성으로 새 서버 만들기" }),
  );
  const dialog = within(
    await screen.findByRole("dialog", { name: "서버 복사" }),
  );
  fireEvent.change(dialog.getByLabelText("새 서버 이름"), {
    target: { value: copied.name },
  });
  const submit = dialog.getByRole("button", { name: "만들기" });
  fireEvent.click(submit);
  fireEvent.click(submit);
  await screen.findByRole("button", { name: copied.name });
  expect(location.search).toContain("server_id=s_3");
  expect(screen.queryByRole("dialog")).toBeNull();
  // 설정 저장 요청은 함께 나가지 않는다.
  expect(calls).toEqual([
    ["POST /servers/s_1/clone", contract("clone.request")],
  ]);
});

/** 서버 상세의 가입 안내만 바꾼 응답 */
const withOnboarding = (change: object) => () =>
  Response.json({
    ...detail,
    onboarding: { ...detail.onboarding, ...change },
  });

test("관리자는 규칙과 환영 글을 고치고 지우며 바꾼 값만 보낸다", async () => {
  answers["GET /servers/s_1"] = withOnboarding({
    rules: null,
    welcome_channel_id: null,
    welcome_text: null,
  });
  const saved = contract("onboarding.response");
  answers["PATCH /servers/s_1/onboarding"] = () => {
    answers["GET /servers/s_1"] = withOnboarding(saved);
    return Response.json(saved);
  };
  setup(options, "u_2");
  const form = within(await screen.findByRole("form", { name: "가입 안내" }));
  const text = form.getByLabelText<HTMLTextAreaElement>("서버 규칙");
  const save = form.getByRole<HTMLButtonElement>("button", {
    name: "가입 안내 저장",
  });
  const channel = form.getByLabelText<HTMLSelectElement>("환영 글을 올릴 채널");
  // 글을 쓸 수 있는 문자 채널만 고른다.
  expect([...channel.options].map((option) => option.text)).toEqual([
    "올리지 않음",
    "모집",
  ]);
  expect(form.queryByLabelText("환영 문구")).toBeNull();
  fireEvent.change(text, { target: { value: "  \n" } });
  expect(save.disabled).toBe(true);
  fireEvent.change(text, { target: { value: saved.rules + "\n" } });
  fireEvent.change(channel, { target: { value: "c_1" } });
  fireEvent.change(form.getByLabelText("환영 문구"), {
    target: { value: saved.welcome_text + " " },
  });
  fireEvent.click(save);
  await form.findByText("저장했어요.");
  expect(text.value).toBe(saved.rules);
  expect(save.disabled).toBe(true);

  fireEvent.change(text, { target: { value: "" } });
  fireEvent.click(save);
  await waitFor(() => expect(calls).toHaveLength(2));
  expect(calls).toEqual([
    ["PATCH /servers/s_1/onboarding", contract("onboarding.request")],
    ["PATCH /servers/s_1/onboarding", { rules: null }],
  ]);
  // 서버 이름과 복사는 소유자만 다룬다.
  expect(screen.queryByRole("form", { name: "서버 설정" })).toBeNull();
});

test("규칙을 저장한 뒤 응답과 다시 받기가 모두 실패하면 지금 값을 확인할 때까지 바꾸지 못하게 한다", async () => {
  const saved = { ...detail.onboarding, rules: "새 규칙", rules_version: 9 };
  // 서버에는 저장됐지만 답도, 다시 받은 값도 오지 않는다.
  answers["PATCH /servers/s_1/onboarding"] = () => {
    answers["GET /servers/s_1"] = fail("INTERNAL_ERROR", 500);
    return fail("INTERNAL_ERROR", 500)();
  };
  setup(options);
  const form = within(await screen.findByRole("form", { name: "가입 안내" }));
  const text = form.getByLabelText<HTMLTextAreaElement>("서버 규칙");
  const save = form.getByRole<HTMLButtonElement>("button", {
    name: "가입 안내 저장",
  });
  const before = text.value;
  fireEvent.change(text, { target: { value: "새 규칙" } });
  fireEvent.click(save);
  await form.findByText(/지금 설정을 확인하지 못했어요/);
  expect(text.disabled).toBe(true);
  expect(save.disabled).toBe(true);

  answers["GET /servers/s_1"] = () =>
    Response.json({ ...detail, onboarding: saved });
  fireEvent.click(form.getByRole("button", { name: "다시 시도" }));
  await waitFor(() => expect(text.disabled).toBe(false));
  expect(form.queryByRole("alert")).toBeNull();

  // 다시 받은 값으로 저장된 것을 확인했다.
  await form.findByText("저장했어요.");

  // 저장 전의 글로 되돌리는 요청도 보낸다.
  calls.length = 0;
  answers["PATCH /servers/s_1/onboarding"] = () =>
    Response.json({ ...saved, rules: before, rules_version: 10 });
  fireEvent.change(text, { target: { value: before } });
  fireEvent.click(save);
  await form.findByText("저장했어요.");
  expect(calls.filter(([key]) => key.startsWith("PATCH"))).toEqual([
    ["PATCH /servers/s_1/onboarding", { rules: before }],
  ]);
});

test("규칙을 저장하는 동안 다시 받기가 실패해도 저장이 끝나기 전에 잠금을 풀 수 없다", async () => {
  let finish!: (response: Response) => void;
  answers["PATCH /servers/s_1/onboarding"] = () =>
    new Promise((resolve) => (finish = resolve));
  setup(options);
  const form = within(await screen.findByRole("form", { name: "가입 안내" }));
  fireEvent.change(form.getByLabelText("서버 규칙"), {
    target: { value: "새 규칙" },
  });
  fireEvent.click(form.getByRole("button", { name: "가입 안내 저장" }));
  await form.findByRole("button", { name: "저장하는 중…" });
  answers["GET /servers/s_1"] = fail("INTERNAL_ERROR", 500);
  act(() => void window.dispatchEvent(new Event("visibilitychange")));
  await screen.findByText("채널을 불러오지 못했어요.");
  expect(form.queryByRole("button", { name: "다시 시도" })).toBeNull();

  const saved = { ...detail.onboarding, rules: "새 규칙", rules_version: 9 };
  answers["GET /servers/s_1"] = () =>
    Response.json({ ...detail, onboarding: saved });
  finish(Response.json(saved));
  await form.findByText("저장했어요.");
});

test("규칙을 저장하지 못했으면 지금 값을 다시 받은 뒤에도 알리고 쓰던 글을 남긴다", async () => {
  const current = answers["GET /servers/s_1"];
  answers["PATCH /servers/s_1/onboarding"] = () => {
    answers["GET /servers/s_1"] = fail("INTERNAL_ERROR", 500);
    return fail("INTERNAL_ERROR", 500)();
  };
  setup(options);
  const form = within(await screen.findByRole("form", { name: "가입 안내" }));
  const text = form.getByLabelText<HTMLTextAreaElement>("서버 규칙");
  fireEvent.change(text, { target: { value: "새 규칙" } });
  fireEvent.click(form.getByRole("button", { name: "가입 안내 저장" }));
  await form.findByText(/확인하지 못했어요/);
  answers["GET /servers/s_1"] = current;
  fireEvent.click(form.getByRole("button", { name: "다시 시도" }));
  await form.findByText(/저장하지 못했어요/);
  expect(text.value).toBe("새 규칙");
  expect(text.disabled).toBe(false);
});

test("규칙이 바뀌면 빨간 점이 보이고, 설정에서 규칙을 보면 사라진다", async () => {
  answers["GET /servers/s_1"] = withOnboarding({
    rules_unread: true,
    can_edit: false,
  });
  answers["PUT /servers/s_1/rules/seen"] = () => {
    answers["GET /servers/s_1"] = withOnboarding({ can_edit: false });
    return new Response(null, { status: 204 });
  };
  setup("/screens/channel-text?server_id=s_1", "u_2");
  const button = await screen.findByRole("button", {
    name: /새벽 스쿼드\s*바뀐 규칙이 있어요/,
  });
  expect(calls).toEqual([]);
  fireEvent.click(button);
  fireEvent.click(
    await screen.findByRole("link", { name: /서버 설정 및 규칙\s*바뀐 규칙/ }),
  );
  await screen.findByText(detail.onboarding.rules);
  await waitFor(() =>
    expect(screen.queryByText("바뀐 규칙이 있어요")).toBeNull(),
  );
  expect(calls).toEqual([
    ["PUT /servers/s_1/rules/seen", contract("rules-seen.request")],
  ]);
});

test("규칙을 고치는 사이 다른 사람이 바꾼 규칙은 읽은 것으로 저장하지 않는다", async () => {
  answers["GET /servers/s_1"] = withOnboarding({});
  answers["PUT /servers/s_1/rules/seen"] = () =>
    new Response(null, { status: 204 });
  setup(options, "u_2");
  const text = await screen.findByLabelText<HTMLTextAreaElement>("서버 규칙");
  fireEvent.change(text, { target: { value: "쓰던 규칙" } });
  answers["GET /servers/s_1"] = withOnboarding({
    rules: "다른 관리자가 바꾼 규칙",
    rules_version: 3,
    rules_unread: true,
  });
  document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));
  await screen.findByText("바뀐 규칙이 있어요");
  expect(text.value).toBe("쓰던 규칙");
  expect(calls).toEqual([]);

  // 쓰던 글을 버려 새 규칙이 보이면 그때 읽은 것으로 저장한다.
  fireEvent.change(text, { target: { value: "다른 관리자가 바꾼 규칙" } });
  await waitFor(() =>
    expect(calls).toEqual([
      ["PUT /servers/s_1/rules/seen", { rules_version: 3 }],
    ]),
  );
});

test("소유자가 아니면 설정을 바꾸는 칸을 보여 주지 않는다", async () => {
  answers["GET /servers/s_1"] = withOnboarding({
    rules: null,
    can_edit: false,
  });
  setup(options, "u_2");
  await screen.findByText("아직 규칙이 없어요.");
  expect(screen.queryByRole("form", { name: "가입 안내" })).toBeNull();
  expect(screen.queryByRole("form", { name: "서버 설정" })).toBeNull();
  expect(screen.queryByRole("region", { name: "서버 복사" })).toBeNull();
  // 멤버, 역할처럼 다른 설정으로 가는 길은 남긴다.
  expect(screen.getByRole("navigation", { name: "관련 화면" })).toBeTruthy();
});

test("공개한 뒤 응답과 다시 받기가 모두 실패하면 지금 값을 확인할 때까지 바꾸지 못하게 한다", async () => {
  const saved = { ...contract("update.response"), visibility: "public" };
  // 서버에는 저장됐지만 답도, 다시 받은 값도 오지 않는다.
  answers["PATCH /servers/s_1"] = () => {
    answers["GET /servers/s_1"] = fail("INTERNAL_ERROR", 500);
    return fail("INTERNAL_ERROR", 500)();
  };
  setup(options);
  const form = within(await screen.findByRole("form", { name: "서버 설정" }));
  const choice = (name: string) =>
    form.getByRole<HTMLInputElement>("radio", { name });
  const save = form.getByRole<HTMLButtonElement>("button", { name: "저장" });
  fireEvent.click(choice("공개"));
  fireEvent.click(save);
  await form.findByText(/지금 설정을 확인하지 못했어요/);
  expect(choice("비공개").disabled).toBe(true);
  expect(save.disabled).toBe(true);

  answers["GET /servers/s_1"] = () =>
    Response.json({ ...detail, server: saved });
  fireEvent.click(form.getByRole("button", { name: "다시 시도" }));
  await waitFor(() => expect(choice("비공개").disabled).toBe(false));
  expect(choice("공개").checked).toBe(true);
  expect(form.queryByRole("alert")).toBeNull();
  // 다시 받은 값으로 저장된 것을 확인했다.
  await form.findByText("저장했어요.");

  calls.length = 0;
  answers["PATCH /servers/s_1"] = () =>
    Response.json({ ...saved, visibility: "private" });
  fireEvent.click(choice("비공개"));
  expect(form.queryByText("저장했어요.")).toBeNull();
  fireEvent.click(save);
  await form.findByText("저장했어요.");
  expect(calls).toEqual([["PATCH /servers/s_1", { visibility: "private" }]]);
});

test("저장하는 동안 다시 받기가 실패해도 저장이 끝나기 전에 잠금을 풀 수 없다", async () => {
  let finish!: (response: Response) => void;
  answers["PATCH /servers/s_1"] = () =>
    new Promise((resolve) => (finish = resolve));
  setup(options);
  const form = within(await screen.findByRole("form", { name: "서버 설정" }));
  fireEvent.click(form.getByRole("radio", { name: "공개" }));
  fireEvent.click(form.getByRole("button", { name: "저장" }));
  await form.findByRole("button", { name: "저장하는 중…" });
  answers["GET /servers/s_1"] = fail("INTERNAL_ERROR", 500);
  act(() => void window.dispatchEvent(new Event("visibilitychange")));
  await screen.findByText("채널을 불러오지 못했어요.");
  expect(form.queryByRole("button", { name: "다시 시도" })).toBeNull();

  const saved = { ...contract("update.response"), visibility: "public" };
  answers["GET /servers/s_1"] = () =>
    Response.json({ ...detail, server: saved });
  finish(Response.json(saved));
  await form.findByText("저장했어요.");
});

test("비공개로 저장하지 못했으면 지금은 공개 서버라고 알리고 다시 고르게 한다", async () => {
  const server = { ...detail.server, visibility: "public" };
  const current = () => Response.json({ ...detail, server });
  answers["GET /servers/s_1"] = current;
  answers["PATCH /servers/s_1"] = () => {
    answers["GET /servers/s_1"] = fail("INTERNAL_ERROR", 500);
    return fail("INTERNAL_ERROR", 500)();
  };
  setup(options);
  const form = within(await screen.findByRole("form", { name: "서버 설정" }));
  const save = form.getByRole<HTMLButtonElement>("button", { name: "저장" });
  fireEvent.click(form.getByRole("radio", { name: "비공개" }));
  fireEvent.click(save);
  await form.findByText(/지금 설정을 확인하지 못했어요/);
  answers["GET /servers/s_1"] = current;
  fireEvent.click(form.getByRole("button", { name: "다시 시도" }));
  await form.findByText(/지금은 공개 서버/);
  expect(
    form.getByRole<HTMLInputElement>("radio", { name: "공개" }).checked,
  ).toBe(true);
  fireEvent.click(form.getByRole("radio", { name: "비공개" }));
  expect(save.disabled).toBe(false);
});

test("공개했는지 모르는 사이 다른 창에서 비공개로 되돌리면 이름만 저장할 때 다시 공개하지 않는다", async () => {
  answers["PATCH /servers/s_1"] = () => {
    answers["GET /servers/s_1"] = fail("INTERNAL_ERROR", 500);
    return fail("INTERNAL_ERROR", 500)();
  };
  setup(options);
  const form = within(await screen.findByRole("form", { name: "서버 설정" }));
  const save = form.getByRole<HTMLButtonElement>("button", { name: "저장" });
  fireEvent.click(form.getByRole("radio", { name: "공개" }));
  fireEvent.click(save);
  await form.findByText(/지금 설정을 확인하지 못했어요/);

  // 서버에는 공개로 저장됐고, 다른 창에서 비공개로 되돌렸다.
  answers["GET /servers/s_1"] = () => Response.json(detail);
  fireEvent.click(form.getByRole("button", { name: "다시 시도" }));
  await form.findByText(/지금은 비공개 서버/);
  expect(
    form.getByRole<HTMLInputElement>("radio", { name: "비공개" }).checked,
  ).toBe(true);

  calls.length = 0;
  answers["PATCH /servers/s_1"] = () =>
    Response.json({ ...detail.server, name: "저녁 스쿼드" });
  fireEvent.change(form.getByLabelText("서버 이름"), {
    target: { value: "저녁 스쿼드" },
  });
  fireEvent.click(save);
  await form.findByText("저장했어요.");
  expect(calls).toEqual([["PATCH /servers/s_1", { name: "저녁 스쿼드" }]]);
});

test("누구나 초대를 켰는지 모르는 사이 다른 창에서 끄면 이름만 저장할 때 다시 켜지 않는다", async () => {
  const server = { ...detail.server, members_can_invite: false };
  const current = () => Response.json({ ...detail, server });
  answers["GET /servers/s_1"] = current;
  answers["PATCH /servers/s_1"] = () => {
    answers["GET /servers/s_1"] = fail("INTERNAL_ERROR", 500);
    return fail("INTERNAL_ERROR", 500)();
  };
  setup(options);
  const form = within(await screen.findByRole("form", { name: "서버 설정" }));
  const save = form.getByRole<HTMLButtonElement>("button", { name: "저장" });
  fireEvent.click(form.getByRole("radio", { name: "멤버 누구나" }));
  fireEvent.click(save);
  await form.findByText(/지금 설정을 확인하지 못했어요/);

  // 서버에는 켜졌고, 다른 창에서 다시 껐다.
  answers["GET /servers/s_1"] = current;
  fireEvent.click(form.getByRole("button", { name: "다시 시도" }));
  await form.findByText(/반영되지 않았어요. 지금은 정해진 사람만/);
  expect(
    form.getByRole<HTMLInputElement>("radio", { name: "정해진 사람만" })
      .checked,
  ).toBe(true);

  calls.length = 0;
  answers["PATCH /servers/s_1"] = () =>
    Response.json({ ...server, name: "저녁 스쿼드" });
  fireEvent.change(form.getByLabelText("서버 이름"), {
    target: { value: "저녁 스쿼드" },
  });
  fireEvent.click(save);
  await form.findByText("저장했어요.");
  expect(calls).toEqual([["PATCH /servers/s_1", { name: "저녁 스쿼드" }]]);
});

test("환영 글을 올리지 않기로 하면 가려진 문구는 보내지 않는다", async () => {
  const onboarding = {
    ...detail.onboarding,
    welcome_channel_id: null,
    welcome_text: null,
  };
  answers["GET /servers/s_1"] = () => Response.json({ ...detail, onboarding });
  answers["PATCH /servers/s_1/onboarding"] = () =>
    Response.json({ ...onboarding, rules: "새 규칙" });
  setup(options);
  const form = within(await screen.findByRole("form", { name: "가입 안내" }));
  const channel = form.getByLabelText<HTMLSelectElement>("환영 글을 올릴 채널");
  fireEvent.change(channel, { target: { value: channel.options[1].value } });
  fireEvent.change(form.getByLabelText("환영 문구"), {
    target: { value: "쓰다 만 문구" },
  });
  fireEvent.change(channel, { target: { value: "" } });
  fireEvent.change(form.getByLabelText("서버 규칙"), {
    target: { value: "새 규칙" },
  });
  calls.length = 0;
  fireEvent.click(form.getByRole("button", { name: "가입 안내 저장" }));
  await form.findByText("저장했어요.");
  expect(calls[0]).toEqual([
    "PATCH /servers/s_1/onboarding",
    { rules: "새 규칙" },
  ]);
});

test("고른 채널이 그사이 없어지면 올리지 않음으로 보이지 않게 한다", async () => {
  const onboarding = { ...detail.onboarding, welcome_channel_id: null };
  answers["GET /servers/s_1"] = () => Response.json({ ...detail, onboarding });
  setup(options);
  const form = within(await screen.findByRole("form", { name: "가입 안내" }));
  const channel = form.getByLabelText<HTMLSelectElement>("환영 글을 올릴 채널");
  const gone = channel.options[1].value;
  fireEvent.change(channel, { target: { value: gone } });
  answers["GET /servers/s_1"] = () =>
    Response.json({
      ...detail,
      onboarding,
      channels: detail.channels.filter(
        (each: { channel_id: string }) => each.channel_id !== gone,
      ),
    });
  act(() => void window.dispatchEvent(new Event("visibilitychange")));
  await form.findByRole("option", { name: "찾을 수 없는 채널" });
  expect(channel.value).toBe(gone);
});
