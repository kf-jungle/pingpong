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
import { clearReturnPath, readReturnPath } from "../account/returnPath";
import * as roomApi from "../room/roomApi";

const contract = (name: string) =>
  JSON.parse(
    readFileSync(
      resolve(process.cwd(), `../contracts/server/${name}.json`),
      "utf8",
    ),
  );
const list = contract("invite-list.response");
const [mine, other] = list.items;
const fail = (code: string, status: number) => () =>
  Response.json({ code }, { status });

const notificationSettings = (targets: unknown[]) =>
  Response.json({
    user_id: "u_1",
    mode: "ALL",
    mentions: true,
    allow_mentions_when_muted: false,
    targets,
  });

function delayedResponse() {
  let resolve!: (response: Response) => void;
  const promise = new Promise<Response>((done) => (resolve = done));
  return { promise, resolve };
}

let answers: Record<string, () => Response | Promise<Response>>;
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

function setup(path: string, loggedIn = true) {
  history.replaceState(null, "", path);
  const me = vi.spyOn(accountApi, "fetchMe");
  if (loggedIn) me.mockResolvedValue(member);
  else me.mockRejectedValue(new ApiError("LOGIN_REQUIRED", 401));
  render(<App />);
}

beforeEach(() => {
  vi.stubEnv("DEV", false);
  vi.spyOn(roomApi, "currentRoomSession").mockResolvedValue({ state: "none" });
  answers = {
    "GET /servers": () => Response.json(contract("list.response")),
    "GET /servers/s_1": () => Response.json(contract("detail.response")),
    "GET /servers/s_1/invites": () => Response.json(list),
    "GET /server-invites/Qm4Zt8": () =>
      Response.json({
        ...contract("invite-preview.response"),
        rules: null,
        rules_version: 0,
      }),
  };
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) => {
      const key = `${init?.method} ${String(url).replace("/api/v1", "")}`;
      if (init?.method !== "GET")
        calls.push([key, init?.body ? JSON.parse(String(init.body)) : null]);
      return (answers[key] ?? fail("INTERNAL_ERROR", 500))();
    }),
  );
});

afterEach(async () => {
  cleanup();
  // 화면을 닫으면 지우는 캐시(gcTime 0)가 다음 시험에 남지 않게 한다.
  await new Promise((resolve) => setTimeout(resolve));
  calls.length = 0;
  clearReturnPath();
  setGuest();
  useAccount.setState({ status: "checking" }, true);
  history.replaceState(null, "", "/");
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const invitesPage = "/screens/server-invites?server_id=s_1";
const links = async () =>
  within(
    await screen.findByRole("list", { name: "사용 중인 초대 링크" }),
  ).getAllByRole("listitem");

test("고른 기간으로 링크를 만들고 새 목록을 보여 준다", async () => {
  let items: unknown[] = [];
  answers["GET /servers/s_1/invites"] = () => Response.json({ items });
  answers["POST /servers/s_1/invites"] = () => {
    items = [mine];
    return Response.json(mine, { status: 201 });
  };
  setup(invitesPage);
  await screen.findByText("아직 사용 중인 링크가 없어요.");
  // 어느 서버의 링크인지 화면 안에 적는다.
  expect(
    await screen.findByRole("heading", { name: "새벽 스쿼드" }),
  ).toBeTruthy();
  expect(
    screen.getByRole<HTMLInputElement>("radio", { name: "7일" }).checked,
  ).toBe(true);
  fireEvent.click(screen.getByRole("radio", { name: "1일" }));
  fireEvent.click(screen.getByRole("button", { name: "링크 만들기" }));

  const input = await screen.findByLabelText<HTMLInputElement>("내 초대 링크");
  expect(input.value).toBe(mine.invite_url);
  expect(calls).toEqual([["POST /servers/s_1/invites", { expires_in: "day" }]]);
  // 한 사람의 링크는 하나라서 다시 만들면 앞 링크가 끝난다고 미리 알린다.
  expect(screen.getByRole("button", { name: "새 링크로 바꾸기" })).toBeTruthy();
  expect(
    screen.getByText("새 링크로 바꾸면 지금 내 링크는 바로 만료돼요."),
  ).toBeTruthy();
});

test("내 링크를 맨 위에 두고, 지울 수 있는 링크만 확인한 뒤 지운다", async () => {
  let items = [{ ...other, can_delete: false }, mine];
  answers["GET /servers/s_1/invites"] = () => Response.json({ items });
  answers["DELETE /servers/s_1/invites/Qm4Zt8"] = () => {
    items = items.slice(0, 1);
    return new Response(null, { status: 204 });
  };
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
  setup(invitesPage);
  const [first, second] = await links();
  expect(within(second).getByText("다른 사람이 만든 링크")).toBeTruthy();
  expect(within(second).getByText("만료 없음")).toBeTruthy();
  expect(within(second).queryByRole("button", { name: "지우기" })).toBeNull();

  const remove = within(first).getByRole("button", { name: "지우기" });
  fireEvent.click(remove);
  expect(calls).toEqual([]);
  confirm.mockReturnValue(true);
  fireEvent.click(remove);
  await waitFor(async () => expect(await links()).toHaveLength(1));
  expect(calls).toEqual([["DELETE /servers/s_1/invites/Qm4Zt8", null]]);
});

test("링크를 복사하고, 복사할 수 없으면 직접 복사하게 선택해 둔다", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
  setup(invitesPage);
  const [first] = await links();
  const copy = within(first).getByRole("button", { name: "복사" });
  fireEvent.click(copy);
  await within(first).findByText("링크를 복사했어요.");
  expect(writeText).toHaveBeenCalledWith(mine.invite_url);

  writeText.mockRejectedValue(new Error("denied"));
  fireEvent.click(copy);
  await within(first).findByText("선택한 링크를 직접 복사해 주세요.");
  expect(document.activeElement).toBe(
    within(first).getByLabelText("내 초대 링크"),
  );
});

test("초대할 권한이 없으면 만들기 대신 부탁할 사람을 알린다", async () => {
  answers["GET /servers/s_1/invites"] = fail("FORBIDDEN", 403);
  setup(invitesPage);
  await screen.findByText(/이 서버에 초대할 권한이 없어요/);
  expect(screen.queryByRole("button", { name: "링크 만들기" })).toBeNull();
});

test("초대 목록을 받지 못하면 다시 시도한다", async () => {
  answers["GET /servers/s_1/invites"] = fail("INTERNAL_ERROR", 500);
  setup(invitesPage);
  await screen.findByText(/초대 링크를 불러오지 못했어요/);
  answers["GET /servers/s_1/invites"] = () => Response.json(list);
  fireEvent.click(screen.getByRole("button", { name: "다시 시도" }));
  expect(await links()).toHaveLength(2);

  // 새로 만든 뒤 목록을 다시 받지 못하면 이미 끝난 앞 링크를 남겨 두지 않는다.
  answers["POST /servers/s_1/invites"] = () => {
    answers["GET /servers/s_1/invites"] = fail("INTERNAL_ERROR", 500);
    return Response.json(mine, { status: 201 });
  };
  fireEvent.click(screen.getByRole("button", { name: "새 링크로 바꾸기" }));
  await screen.findByText(/초대 링크를 불러오지 못했어요/);
  expect(screen.queryByLabelText("내 초대 링크")).toBeNull();
});

// 채널을 볼 수 있는지는 알림 설정의 대상 목록으로 정한다.
function joinWithSettings(...answer: (() => Response | Promise<Response>)[]) {
  // 알림 소켓이 다시 연결되면서 우연히 새로 받거나 다음 시험까지 캐시를 남기지 않게 한다.
  vi.stubGlobal("WebSocket", undefined);
  const settings = vi.fn(() => (answer.shift() ?? joinedSettings)());
  answers["GET /me/notification-settings"] = settings;
  answers["POST /server-invites/Qm4Zt8/join"] = () =>
    Response.json(contract("invite-join.response"), { status: 201 });
  setup("/s/Qm4Zt8");
  return settings;
}
/** 화면을 연 회원(u_1)과 동의한 규칙의 번호 */
const agreement = (rules?: number) => ({
  ...contract("join.request"),
  expected_user_id: "u_1",
  rules_version: rules,
});
const joinedSettings = () =>
  notificationSettings([
    {
      server_id: "s_1",
      server_name: "새벽 스쿼드",
      channel_id: "c_1",
      channel_name: "모집",
      can_write: true,
    },
  ]);

test("회원은 초대받은 서버를 확인하고 들어가 그 서버를 연다", async () => {
  joinWithSettings();
  const dialog = within(
    await screen.findByRole("dialog", { name: "서버 초대" }),
  );
  await dialog.findByText("새벽 스쿼드");
  expect(dialog.getByText("멤버 2명")).toBeTruthy();
  fireEvent.click(dialog.getByRole("button", { name: "서버에 들어가기" }));
  await screen.findByRole("heading", { name: "모집" });
  expect(location.pathname).toBe("/screens/channel-text");
  expect(new URLSearchParams(location.search).get("server_id")).toBe("s_1");
  expect(calls).toEqual([["POST /server-invites/Qm4Zt8/join", agreement()]]);
});

test("초대받은 서버에 규칙이 있으면 지금 규칙에 동의해야 들어간다", async () => {
  const preview = contract("invite-preview.response");
  answers["GET /server-invites/Qm4Zt8"] = () => Response.json(preview);
  answers["GET /servers"] = () => Response.json({ items: [] });
  joinWithSettings();
  const enter = answers["POST /server-invites/Qm4Zt8/join"];
  answers["POST /server-invites/Qm4Zt8/join"] = () => {
    answers["GET /server-invites/Qm4Zt8"] = () =>
      Response.json({ ...preview, rules: "새로 바뀐 규칙", rules_version: 3 });
    answers["POST /server-invites/Qm4Zt8/join"] = enter;
    return fail("SERVER_RULES_NOT_AGREED", 409)();
  };
  await screen.findByText(preview.rules);
  const agree = screen.getByRole<HTMLInputElement>("checkbox", {
    name: "규칙을 읽었고 동의해요",
  });
  const join = screen.getByRole<HTMLButtonElement>("button", {
    name: "서버에 들어가기",
  });
  expect(join.disabled).toBe(true);
  fireEvent.click(agree);
  fireEvent.click(join);

  await screen.findByText("새로 바뀐 규칙");
  screen.getByText(/다시 읽고 동의해 주세요/);
  expect(agree.checked).toBe(false);
  expect(join.disabled).toBe(true);
  fireEvent.click(agree);
  fireEvent.click(join);
  await screen.findByRole("heading", { name: "모집" });
  expect(calls).toEqual([
    ["POST /server-invites/Qm4Zt8/join", agreement(2)],
    ["POST /server-invites/Qm4Zt8/join", agreement(3)],
  ]);
});

test("이미 들어온 멤버가 초대를 열면 규칙에 다시 동의받지 않는다", async () => {
  answers["GET /server-invites/Qm4Zt8"] = () =>
    Response.json(contract("invite-preview.response"));
  const list = delayedResponse();
  const mine = answers["GET /servers"];
  answers["GET /servers"] = () => list.promise;
  joinWithSettings();
  const join = await screen.findByRole<HTMLButtonElement>("button", {
    name: "서버에 들어가기",
  });
  // 멤버인지 알기 전에는 묻지도 들여보내지도 않는다.
  expect(join.disabled).toBe(true);
  expect(screen.queryByRole("checkbox")).toBeNull();
  list.resolve(await mine());
  await waitFor(() => expect(join.disabled).toBe(false));
  expect(screen.queryByRole("checkbox")).toBeNull();
  fireEvent.click(join);
  await screen.findByRole("heading", { name: "모집" });
  expect(calls).toEqual([["POST /server-invites/Qm4Zt8/join", agreement()]]);
});

test("초대를 보는 사이 서버에서 나가게 됐으면 규칙에 동의받고 다시 들어간다", async () => {
  answers["GET /server-invites/Qm4Zt8"] = () =>
    Response.json(contract("invite-preview.response"));
  joinWithSettings();
  const enter = answers["POST /server-invites/Qm4Zt8/join"];
  answers["POST /server-invites/Qm4Zt8/join"] = fail(
    "SERVER_RULES_NOT_AGREED",
    409,
  );
  const join = await screen.findByRole<HTMLButtonElement>("button", {
    name: "서버에 들어가기",
  });
  await waitFor(() => expect(join.disabled).toBe(false));
  fireEvent.click(join);
  fireEvent.click(
    await screen.findByRole("checkbox", { name: "규칙을 읽었고 동의해요" }),
  );
  answers["POST /server-invites/Qm4Zt8/join"] = enter;
  fireEvent.click(join);
  await screen.findByRole("heading", { name: "모집" });
  expect(calls).toEqual([
    ["POST /server-invites/Qm4Zt8/join", agreement()],
    ["POST /server-invites/Qm4Zt8/join", agreement(2)],
  ]);
});

test("다른 탭에서 계정이 바뀌어 거절되면 이유를 알린다", async () => {
  joinWithSettings();
  answers["POST /server-invites/Qm4Zt8/join"] = fail("FORBIDDEN", 403);
  fireEvent.click(
    await screen.findByRole("button", { name: "서버에 들어가기" }),
  );
  await screen.findByText(/로그인한 계정이 바뀌었어요/);
  expect(location.pathname).toBe("/s/Qm4Zt8");
});

test("차단된 사람은 들어가지 못하고 이유를 본다", async () => {
  joinWithSettings();
  answers["POST /server-invites/Qm4Zt8/join"] = fail("SERVER_BANNED", 403);
  fireEvent.click(
    await screen.findByRole("button", { name: "서버에 들어가기" }),
  );
  await screen.findByText("이 서버에서 차단되어 들어갈 수 없어요.");
  expect(location.pathname).toBe("/s/Qm4Zt8");
});

test("로그인하지 않아도 규칙을 읽지만 동의는 로그인한 뒤에 한다", async () => {
  answers["GET /server-invites/Qm4Zt8"] = () =>
    Response.json(contract("invite-preview.response"));
  setup("/s/Qm4Zt8", false);
  await screen.findByText(contract("invite-preview.response").rules);
  expect(screen.queryByRole("checkbox")).toBeNull();
});

test("가입하면 새 서버의 채널을 볼 수 있게 된 뒤에 그 서버를 연다", async () => {
  const later = delayedResponse();
  const settings = joinWithSettings(
    () => notificationSettings([]),
    () => later.promise,
  );
  await waitFor(() => expect(settings).toHaveBeenCalledOnce());
  fireEvent.click(
    await screen.findByRole("button", { name: "서버에 들어가기" }),
  );
  await waitFor(() => expect(settings).toHaveBeenCalledTimes(2));
  await act(() => new Promise((resolve) => setTimeout(resolve, 100)));
  expect(location.pathname).toBe("/s/Qm4Zt8");
  later.resolve(joinedSettings());
  await screen.findByRole("heading", { name: "모집" });
  expect(screen.queryByText("이 채널을 볼 수 없어요.")).toBeNull();
  expect(await screen.findByRole("region", { name: "채널 대화" })).toBeTruthy();
});

test("가입 전에 보낸 조회가 늦게 끝나도 새 서버의 채널을 연다", async () => {
  const before = delayedResponse();
  const settings = joinWithSettings(() => before.promise);
  fireEvent.click(
    await screen.findByRole("button", { name: "서버에 들어가기" }),
  );
  await waitFor(() =>
    expect(calls).toEqual([["POST /server-invites/Qm4Zt8/join", agreement()]]),
  );
  await act(() => new Promise((resolve) => setTimeout(resolve, 100)));
  before.resolve(notificationSettings([]));
  expect(await screen.findByRole("region", { name: "채널 대화" })).toBeTruthy();
  expect(settings).toHaveBeenCalledTimes(2);
});

test("로그인하지 않았으면 서버를 먼저 보여 주고 로그인한 뒤 같은 초대로 돌아온다", async () => {
  setup("/s/Qm4Zt8", false);
  const dialog = within(
    await screen.findByRole("dialog", { name: "서버 초대" }),
  );
  await dialog.findByText("새벽 스쿼드");
  expect(dialog.queryByRole("button", { name: "서버에 들어가기" })).toBeNull();
  expect(dialog.getByRole("link", { name: "Google로 계속하기" })).toBeTruthy();
  fireEvent.click(dialog.getByRole("link", { name: "이메일로 계속하기" }));
  await screen.findByRole("heading", { name: "로그인" });
  expect(readReturnPath()?.path).toBe("/s/Qm4Zt8");

  // 로그인이 끝나면 로그인 화면이 저장한 초대로 보낸다.
  act(() => useAccount.setState({ status: "member", member }, true));
  await screen.findByRole("button", { name: "서버에 들어가기" });
  expect(location.pathname).toBe("/s/Qm4Zt8");
  expect(readReturnPath()).toBeNull();
});

test.each([
  ["INVITE_EXPIRED", 410, /만료된 초대 링크예요/],
  ["INVITE_NOT_FOUND", 404, /없는 초대 링크예요/],
])("%s 링크로는 들어갈 수 없다고 알린다", async (code, status, text) => {
  answers["GET /server-invites/Qm4Zt8"] = fail(code, status);
  setup("/s/Qm4Zt8");
  await screen.findByText(text);
  expect(screen.queryByRole("button", { name: "서버에 들어가기" })).toBeNull();
  expect(screen.queryByRole("button", { name: "다시 시도" })).toBeNull();
});

test("링크를 바꾸는 동안에는 곧 끝날 링크를 복사할 수 없다", async () => {
  let finish = () => {};
  const waiting = new Promise<void>((done) => (finish = done));
  answers["POST /servers/s_1/invites"] = async () => {
    await waiting;
    return Response.json(mine, { status: 201 });
  };
  setup(invitesPage);
  await links();
  fireEvent.click(screen.getByRole("button", { name: "새 링크로 바꾸기" }));
  await screen.findByRole("button", { name: "만드는 중…" });
  const copies = () =>
    screen.getAllByRole<HTMLButtonElement>("button", { name: "복사" });
  expect(copies().every((button) => button.disabled)).toBe(true);
  finish();
  await waitFor(() => expect(copies()[0].disabled).toBe(false));
});

test("가입을 기다리다 화면을 닫으면 나중에 서버 화면으로 끌고 가지 않는다", async () => {
  let finish = () => {};
  const waiting = new Promise<void>((done) => (finish = done));
  let joined = false;
  answers["POST /server-invites/Qm4Zt8/join"] = async () => {
    await waiting;
    joined = true;
    return Response.json(contract("invite-join.response"), { status: 201 });
  };
  setup("/s/Qm4Zt8");
  fireEvent.click(
    await screen.findByRole("button", { name: "서버에 들어가기" }),
  );
  fireEvent.click(screen.getByRole("button", { name: "닫기" }));
  await screen.findByRole("heading", { name: "파티 찾기" });
  finish();
  await waitFor(() => expect(joined).toBe(true));
  await new Promise((done) => setTimeout(done, 50));
  expect(location.pathname).toBe("/screens/home");
});

test("가입에 실패한 뒤 링크가 지워지면 앞의 오류 대신 만료를 알린다", async () => {
  answers["POST /server-invites/Qm4Zt8/join"] = fail("INTERNAL_ERROR", 500);
  setup("/s/Qm4Zt8");
  fireEvent.click(
    await screen.findByRole("button", { name: "서버에 들어가기" }),
  );
  await screen.findByText(/서버에 연결할 수 없어요/);
  expect(screen.getByRole("button", { name: "서버에 들어가기" })).toBeTruthy();

  // 다른 탭에 다녀오면 초대를 다시 확인한다.
  answers["GET /server-invites/Qm4Zt8"] = fail("INVITE_EXPIRED", 410);
  act(() => void window.dispatchEvent(new Event("visibilitychange")));
  await screen.findByText(/만료된 초대 링크예요/);
  expect(screen.queryByRole("button", { name: "서버에 들어가기" })).toBeNull();
});

test("가입하다 로그인이 풀리면 다시 로그인하게 한다", async () => {
  answers["POST /server-invites/Qm4Zt8/join"] = fail("LOGIN_REQUIRED", 401);
  setup("/s/Qm4Zt8");
  fireEvent.click(
    await screen.findByRole("button", { name: "서버에 들어가기" }),
  );
  await screen.findByRole("link", { name: "이메일로 계속하기" });
});

test("다른 계정으로 바뀌면 앞 계정의 가입 오류를 지운다", async () => {
  answers["POST /server-invites/Qm4Zt8/join"] = fail("INTERNAL_ERROR", 500);
  setup("/s/Qm4Zt8");
  fireEvent.click(
    await screen.findByRole("button", { name: "서버에 들어가기" }),
  );
  await screen.findByText(/서버에 연결할 수 없어요/);
  act(() =>
    useAccount.setState(
      { status: "member", member: { ...member, userId: "u_2" } },
      true,
    ),
  );
  await screen.findByRole("button", { name: "서버에 들어가기" });
  expect(screen.queryByRole("alert")).toBeNull();
});

test("보고 있는 사이 링크가 지워지면 들어가기를 없애고 만료를 알린다", async () => {
  answers["POST /server-invites/Qm4Zt8/join"] = fail("INVITE_EXPIRED", 410);
  setup("/s/Qm4Zt8");
  fireEvent.click(
    await screen.findByRole("button", { name: "서버에 들어가기" }),
  );
  await screen.findByText(/만료된 초대 링크예요/);
  expect(screen.queryByRole("button", { name: "서버에 들어가기" })).toBeNull();
  expect(screen.queryByText("새벽 스쿼드")).toBeNull();
});
