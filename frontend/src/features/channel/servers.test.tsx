import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { QueryClient } from "@tanstack/react-query";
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
import { focusManager } from "@tanstack/react-query";
import { App } from "../../App";
import { setGuest, setMember, useAccount } from "../account/account";
import * as accountApi from "../account/accountApi";
import * as roomApi from "../room/roomApi";
import { ApiError } from "../../shared/api/client";
import { useInvitation } from "../onboarding/invitation";
import { useSession } from "../room/session";
import { useCategoryFolds } from "./categoryFolds";

const contract = (name: string) =>
  JSON.parse(
    readFileSync(
      resolve(process.cwd(), `../contracts/server/${name}.json`),
      "utf8",
    ),
  );
const listed = contract("list.response");
// 기존 서버의 공개 파티 목록과 준비 중인 음성 채널도 계속 지원한다.
const detail = { ...contract("detail.response"), voice_rooms_enabled: false };

/** 한 경로에 같은 답을 여러 번 줄 수 있게 요청마다 새 응답을 만든다. */
let answers: Record<string, () => Response | Promise<Response>>;
const calls: [string, unknown][] = [];
/** App 안의 조회 캐시는 밖에서 꺼낼 수 없어, 화면을 그릴 때 쓴 캐시를 기억해 둔다. */
let caches: QueryClient[];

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
  caches = vi.spyOn(QueryClient.prototype, "mount").mock
    .contexts as QueryClient[];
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
  // 앞 시험이 받은 서버 정보가 남으면 다음 시험이 그 채널을 먼저 연다.
  caches.forEach((cache) => cache.clear());
  calls.length = 0;
  useInvitation.setState(useInvitation.getInitialState(), true);
  useSession.setState({ current: null });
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
  const combo = dialog.getByRole("combobox", { name: "카테고리" });
  expect(combo.tagName).toBe("BUTTON");
  fireEvent.click(combo);
  fireEvent.keyDown(combo, { key: "Escape" });
  expect(dialog.queryByRole("listbox")).toBeNull();
  fireEvent.click(combo);
  fireEvent.keyDown(combo, { key: "Home" });
  fireEvent.keyDown(combo, { key: "Enter" });
  expect(combo.textContent).toBe("없음");
  fireEvent.click(combo);
  fireEvent.click(dialog.getByRole("option", { name: "배틀그라운드" }));
  expect(combo.textContent).toBe("배틀그라운드");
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
  // 뒤에 있던 화면의 제목은 창이 닫히기 전에도 보인다. 창이 사라진 뒤에 답을 보낸다.
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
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

test("서버 채널은 공개 파티 조회에 실패해도 열리고 재시도 후 파티 입장을 확인한다", async () => {
  answers["GET /rooms?sidebar=true&limit=20"] = () =>
    Response.json({ code: "INTERNAL_ERROR" }, { status: 500 });
  setup(serverPage);
  fireEvent.click(await screen.findByRole("link", { name: /^파티 모집/ }));
  const section = within(
    await screen.findByRole("region", { name: "전체 공개 파티" }),
  );
  const retry = await section.findByRole("button", { name: "다시 시도" });
  expect(
    within(await channels()).getByRole("link", { name: "모집" }),
  ).toBeTruthy();
  const item = {
    name: "스쿼드",
    game: "pubg",
    map: null,
    langs: ["ko"],
    participants: 2,
    capacity: 4,
  };
  answers["GET /rooms?sidebar=true&limit=20"] = () =>
    Response.json({
      items: [{ ...item, invite_code: "preview-link" }],
      next_before: null,
    });
  answers["GET /invites/preview-link"] = () => Response.json(item);
  fireEvent.click(retry);
  const party = await section.findByRole("button", { name: /스쿼드/ });
  expect(section.getByText("빈자리 2명")).toBeTruthy();
  expect(section.getByRole("button", { name: "파티 만들기" })).toBeTruthy();
  fireEvent.click(party);
  await screen.findByLabelText("닉네임");
  expect(location.pathname).toBe("/rooms/join");
  expect(JSON.stringify(history.state)).not.toContain("preview-link");
  expect(location.href).not.toContain("preview-link");
  expect(calls).toEqual([]);
});

test("서버 음성 채널에는 서버가 준 인원과 언어만 표시하고 서버 멤버를 임의로 배치하지 않는다", async () => {
  answers["GET /rooms?sidebar=true&limit=20"] = () =>
    Response.json({ items: [], next_before: null });
  answers["GET /servers/s_1"] = () =>
    Response.json({
      ...detail,
      channels: detail.channels.map((c: { type: string }) =>
        c.type === "voice"
          ? { ...c, participants: 3, langs: ["en", "ko", "en"] }
          : c,
      ),
    });
  setup(serverPage);
  await screen.findByRole("link", { name: /^파티 모집/ });
  const menu = within(await channels());
  const link = menu.getByRole("link", { name: /음성 1/ });
  expect(link.textContent).toContain("3명");
  expect(link.textContent).toContain("EN · KO");
  expect(menu.queryByText("Emma")).toBeNull();
  expect(screen.queryByRole("list", { name: "음성 참여자" })).toBeNull();
});

test("사이드바에서 팀 수만 요청하고 중앙에서 전체 모집을 본 뒤 이전 채널로 돌아간다", async () => {
  const search = vi.spyOn(roomApi, "searchPublicParties");
  answers["GET /rooms?sidebar=true&summary=true"] = () =>
    Response.json(
      JSON.parse(
        readFileSync(
          resolve(
            process.cwd(),
            "../contracts/room/public-rooms-summary.response.json",
          ),
          "utf8",
        ),
      ),
    );
  answers["GET /rooms?sidebar=true&limit=20"] = () =>
    Response.json({ items: [], next_before: null });
  setup(serverPage);
  const link = await screen.findByRole("link", { name: /파티 모집.*1팀/ });
  expect(search).not.toHaveBeenCalled();
  fireEvent.click(link);
  await screen.findByText("모집 중인 공개 파티가 없어요.");
  expect(location.pathname).toBe("/screens/party-board");
  expect(
    within(await channels())
      .getAllByRole("link")
      .every((a) => !a.hasAttribute("aria-current")),
  ).toBe(true);
  fireEvent.click(screen.getByRole("link", { name: "이전 채널로 돌아가기" }));
  await waitFor(() => expect(location.pathname).toBe("/screens/channel-text"));
  expect(new URLSearchParams(location.search).get("server_id")).toBe("s_1");
});

test("파티 만들기는 공개 범위를 직접 확인하고 설정 화면에서 목록으로 돌아갈 수 있다", async () => {
  setup("/screens/party-board?server_id=s_1");
  fireEvent.click(await screen.findByRole("button", { name: "파티 만들기" }));
  expect(
    ((await screen.findByLabelText("공개 범위")) as HTMLSelectElement).value,
  ).toBe("public");
  fireEvent.click(
    within(screen.getByRole("dialog")).getByRole("button", { name: "취소" }),
  );
  await screen.findByRole("region", { name: "전체 공개 파티" });
  expect(location.search).toContain("server_id=s_1");
});

test("입장 전에도 방마다 음성에 연결된 사람만 보이며 새로고침하면 종료한 사람이 사라진다", async () => {
  const {
    items: [party],
  } = JSON.parse(
    readFileSync(
      resolve(
        process.cwd(),
        "../contracts/room/public-rooms-sidebar.response.json",
      ),
      "utf8",
    ),
  );
  const other = {
    ...party,
    name: "다른 스쿼드",
    invite_code: "another-party",
    voice_participants: [{ number: 1, nickname: "여름", speak_lang: "ja" }],
  };
  answers["GET /rooms?sidebar=true&limit=20"] = () =>
    Response.json({ items: [party, other], next_before: null });
  setup("/screens/party-board?server_id=s_1");
  const voices = within(
    await screen.findByRole("list", { name: "에란겔 스쿼드 음성 참여자" }),
  );
  expect(voices.getAllByRole("listitem")).toHaveLength(2);
  expect(voices.getByText("Alex")).toBeTruthy();
  expect(voices.getByText("EN")).toBeTruthy();
  expect(voices.queryByRole("button")).toBeNull();
  expect(voices.queryByRole("img", { name: "말하는 중" })).toBeNull();
  const peers = within(
    screen.getByRole("list", { name: "다른 스쿼드 음성 참여자" }),
  );
  expect(peers.getByText("여름")).toBeTruthy();
  expect(peers.getByText("JA")).toBeTruthy();
  expect(peers.queryByText("Alex")).toBeNull();
  answers["GET /rooms?sidebar=true&limit=20"] = () =>
    Response.json({
      items: [{ ...party, voice_participants: [] }],
      next_before: null,
    });
  fireEvent.click(screen.getByRole("button", { name: "공개 파티 새로고침" }));
  await waitFor(() => expect(screen.queryByText("Alex")).toBeNull());
  expect(screen.queryByText("여름")).toBeNull();
  expect(
    screen.getByRole("button", { name: /에란겔 스쿼드/ }).closest("li")
      ?.textContent,
  ).toContain("3/4");
});

test("방 인원보다 음성 명단이 길거나 방 안의 번호가 중복되면 노출하지 않는다", async () => {
  const {
    items: [party],
  } = JSON.parse(
    readFileSync(
      resolve(
        process.cwd(),
        "../contracts/room/public-rooms-sidebar.response.json",
      ),
      "utf8",
    ),
  );
  for (const item of [
    { ...party, participants: 1 },
    {
      ...party,
      voice_participants: [
        party.voice_participants[0],
        party.voice_participants[0],
      ],
    },
  ]) {
    answers["GET /rooms?sidebar=true&limit=20"] = () =>
      Response.json({ items: [item], next_before: null });
    await expect(
      roomApi.searchPublicParties(
        "",
        "",
        null,
        new AbortController().signal,
        true,
      ),
    ).rejects.toThrow();
  }
});

test("서버 모집은 같은 음성방으로 연결하고 마감된 방은 명단만 보여 준다", async () => {
  const active = contract("voice-active.response");
  const full = {
    ...active,
    channel_id: "c_full",
    name: "듀오",
    participants: 2,
    voice_room: {
      ...active.voice_room,
      room_id: "r_full",
      capacity: 2,
      recruitment_title: "정원이 찬 모집",
    },
  };
  const closed = {
    ...active,
    channel_id: "c_closed",
    name: "로비",
    voice_room: {
      ...active.voice_room,
      room_id: "r_closed",
      recruitment_title: null,
    },
  };
  answers["GET /servers/s_voice"] = () =>
    Response.json({
      ...contract("detail.response"),
      server: { ...detail.server, server_id: "s_voice" },
      channels: [
        { ...detail.channels[0], name: active.name, category_id: null },
        active,
        full,
        closed,
      ],
    });
  const list = vi.spyOn(roomApi, "countPublicParties");
  setup("/screens/party-board?server_id=s_voice");
  const board = within(
    await screen.findByRole("region", { name: "서버 파티 모집" }),
  );
  expect(board.getByText("랭크 듀오")).toBeTruthy();
  expect(board.queryByText("정원이 찬 모집")).toBeNull();
  expect(within(await channels()).getAllByText("모집 중")).toHaveLength(1);
  expect(screen.getByLabelText("로비 음성 참여자")).toBeTruthy();
  expect(list).not.toHaveBeenCalled();
  const links = within(await channels()).getAllByRole("link");
  expect(
    links.slice(0, 2).map((el) => el.getAttribute("aria-description")),
  ).toEqual(["채팅 채널", "음성 채널"]);
  fireEvent.click(board.getByRole("button", { name: "랭크 듀오 참여하기" }));
  const dialog = await screen.findByRole("dialog", { name: "음성 사용 동의" });
  expect(dialog.textContent).toContain("최대 30분");
  expect(dialog.textContent).toContain("그 말의 글과 번역문을 OpenAI로");
  expect(location.search).toBe("?server_id=s_voice&channel_id=c_2");
  expect(
    dialog.querySelector("[name=capacity],[name=game],[name=nickname]"),
  ).toBeNull();
  expect(calls).toEqual([]);
  fireEvent.click(within(dialog).getByRole("button", { name: "취소" }));
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("동의한 회원이 음성 채널을 누르면 저장된 프로필로 한 번만 입장하고 선택 동의는 끈다", async () => {
  answers["GET /servers/s_1"] = () =>
    Response.json(contract("detail.response"));
  const key = "POST /channels/c_2/join";
  answers[key] = () =>
    Response.json({ code: "ROOM_SESSION_CHANGED" }, { status: 409 });
  setup(serverPage);
  const menu = within(await channels());
  const voice = await menu.findByRole("link", { name: "음성 1" });
  const profile = {
    ...member,
    aiProcessing: true,
    speakLang: "en",
    listenLang: "ja",
  } as const;
  vi.mocked(accountApi.fetchMe).mockResolvedValue(profile);
  act(() => setMember(profile));
  expect(calls).toEqual([]);
  fireEvent.click(voice);
  await waitFor(() => expect(calls).toHaveLength(1));
  expect(calls[0][0]).toBe(key);
  expect(calls[0][1]).toMatchObject({
    nickname: member.nickname,
    speak_lang: "en",
    listen_lang: "ja",
    from_recruitment: false,
    consents: { ai_processing: true, voice_sample: false, transcript: false },
  });
  expect(calls[0][1]).not.toHaveProperty("capacity");
  expect(calls[0][1]).not.toHaveProperty("game");
  expect(screen.queryByRole("dialog", { name: "음성 사용 동의" })).toBeNull();
});

test("다른 기기에서 동의를 철회하면 다시 동의를 받기 전에는 음성 채널에 입장하지 않는다", async () => {
  answers["GET /servers/s_1"] = () =>
    Response.json(contract("detail.response"));
  setup(serverPage);
  const menu = within(await channels());
  const voice = await menu.findByRole("link", { name: "음성 1" });
  act(() => setMember({ ...member, aiProcessing: true }));
  vi.mocked(accountApi.fetchMe).mockResolvedValue({
    ...member,
    aiProcessing: false,
  });
  fireEvent.click(voice);
  const consent = within(
    await screen.findByRole("dialog", { name: "음성 사용 동의" }),
  );
  fireEvent.click(consent.getByRole("button", { name: "취소" }));
  expect(calls).toEqual([]);
});

test("음성방 입장 요청은 먼저 조회한 최신 계정의 언어와 닉네임을 사용한다", async () => {
  answers["GET /servers/s_1"] = () =>
    Response.json(contract("detail.response"));
  answers["POST /channels/c_2/join"] = () =>
    Response.json({ code: "ROOM_SESSION_CHANGED" }, { status: 409 });
  setup(serverPage);
  const voice = await within(await channels()).findByRole("link", {
    name: "음성 1",
  });
  act(() =>
    setMember({
      ...member,
      aiProcessing: true,
      speakLang: "ko",
      listenLang: "en",
    }),
  );
  vi.mocked(accountApi.fetchMe).mockResolvedValue({
    ...member,
    nickname: "새 별명",
    aiProcessing: true,
    speakLang: "ja",
    listenLang: "zh",
  });
  fireEvent.click(voice);
  await waitFor(() => expect(calls).toHaveLength(1));
  expect(calls[0][1]).toMatchObject({
    nickname: "새 별명",
    speak_lang: "ja",
    listen_lang: "zh",
  });
});

test("음성방 화면에서 이전 참여 상태를 확인하여 새 입장 없이 복귀한다", async () => {
  const active = contract("voice-active.response");
  // 복귀용 채널 목록이 다음 테스트의 서버 상세 캐시에 남지 않도록 서버를 분리한다.
  answers["GET /servers/s_resume"] = () =>
    Response.json({
      ...contract("detail.response"),
      server: { ...detail.server, server_id: "s_resume" },
      channels: [active],
    });
  vi.mocked(roomApi.currentRoomSession).mockResolvedValue({
    state: "ready",
    roomId: active.voice_room.room_id,
    participantId: "p_1",
    sessionVersion: 7,
    reconnectDeadlineAt: null,
  });
  const resume = vi.spyOn(roomApi, "resumeRoom").mockResolvedValue({
    roomId: active.voice_room.room_id,
    participantId: "p_1",
    roomToken: "room-test",
    livekitToken: "call-test",
    resumeTarget: "call",
    sessionVersion: 8,
  });
  setup("/screens/channel-voice?server_id=s_resume&channel_id=c_2");
  const button = await screen.findByRole("button", {
    name: "기존 방으로 돌아가기",
  });
  fireEvent.click(button);
  await waitFor(() =>
    expect(useSession.getState().current?.roomId).toBe(
      active.voice_room.room_id,
    ),
  );
  expect(resume).toHaveBeenCalledTimes(1);
  expect(
    calls.filter(([key]) => key === "POST /channels/c_2/join"),
  ).toHaveLength(0);
});

test("동의 확인 도중 다른 계정이 조회되면 동의 저장과 음성방 입장을 모두 중단한다", async () => {
  answers["GET /servers/s_1"] = () =>
    Response.json(contract("detail.response"));
  setup(serverPage);
  const voice = await within(await channels()).findByRole("link", {
    name: "음성 1",
  });
  fireEvent.click(voice);
  const confirm = await screen.findByRole("button", { name: "동의하고 입장" });
  const patch = vi.spyOn(accountApi, "patchMe");
  vi.mocked(accountApi.fetchMe).mockResolvedValue({
    ...member,
    userId: "u_2",
    aiProcessing: false,
  });
  fireEvent.click(confirm);
  await waitFor(() =>
    expect(useAccount.getState()).toMatchObject({ member: { userId: "u_2" } }),
  );
  expect(patch).not.toHaveBeenCalled();
  expect(calls).toEqual([]);
});

test.each(["성공", "인증 만료"])(
  "동의 저장 중 계정이 바뀌면 이전 계정의 %s 응답을 무시하고 입장하지 않는다",
  async (result) => {
    answers["GET /servers/s_1"] = () =>
      Response.json(contract("detail.response"));
    let finish!: () => void;
    const pending = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const patch = vi
      .spyOn(accountApi, "patchMe")
      .mockImplementation(async () => {
        await pending;
        if (result === "인증 만료") throw new ApiError("LOGIN_REQUIRED", 401);
        return { ...member, aiProcessing: true };
      });
    const enter = vi.spyOn(roomApi, "enterRoom");
    setup(serverPage);
    fireEvent.click(
      await within(await channels()).findByRole("link", { name: "음성 1" }),
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "동의하고 입장" }),
    );
    await waitFor(() => expect(patch).toHaveBeenCalledTimes(1));
    const next = { ...member, userId: "u_2", aiProcessing: false };
    act(() => setMember(next));
    await act(async () => {
      finish();
      await pending;
    });
    expect(useAccount.getState()).toEqual({ status: "member", member: next });
    expect(enter).not.toHaveBeenCalled();
    expect(calls).toEqual([]);
  },
);

const permissionPath = "/screens/channel-settings?server_id=s_1&channel_id=c_1";
const permissionApi = "/channels/c_1/permissions";
const unconfigured = {
  channel_id: "c_1",
  configured: false,
  is_private: false,
  rules: [],
  version: "a".repeat(64),
};

function permissionRoster() {
  for (const [path, file] of [
    ["members", "list"],
    ["roles", "roles"],
  ])
    answers["GET /servers/s_1/" + path] = () =>
      Response.json(contract("../member/" + file + ".response"));
}

test("채널 소유자만 설정을 열며 비활성 응답을 빈 설정으로 간주하지 않는다", async () => {
  answers["GET " + permissionApi] = () => new Response(null, { status: 501 });
  setup(serverPage);
  fireEvent.click(await screen.findByRole("link", { name: "모집 권한 설정" }));
  await screen.findByText("채널 권한 설정이 아직 활성화되지 않았습니다.");
  expect(location.pathname + location.search).toBe(permissionPath);
  expect(screen.queryByRole("switch")).toBeNull();
  expect(calls).toEqual([]);
});

test.each([
  "",
  "&channel_id=c_1&channel_id=c_3",
  "&channel_id=..",
  "&channel_id=c_4",
])("주소에 유효한 채널이 하나 없으면 조회하지 않는다 (%s)", async (query) => {
  setup("/screens/channel-settings?server_id=s_1" + query);
  await screen.findByText("서버에서 채널을 선택해 주세요.");
  // 어느 채널로든 권한을 묻지 않아야 한다.
  expect(
    vi
      .mocked(fetch)
      .mock.calls.filter(([url]) => String(url).endsWith("/permissions")),
  ).toEqual([]);
});

test("음성 채널은 메뉴에서 권한 화면을 열고, 보기와 입장만 정해 저장한다", async () => {
  permissionRoster();
  const empty = { ...unconfigured, channel_id: "c_2" };
  const rules = [
    { action: "read", audience: "everyone", target_id: null, allowed: false },
    { action: "read", audience: "user", target_id: "u_3", allowed: true },
  ];
  answers["GET /channels/c_2/permissions"] = () => Response.json(empty);
  answers["PUT /channels/c_2/permissions"] = () =>
    Response.json({ ...empty, configured: true, is_private: true, rules });
  setup(serverPage);
  await screen.findByRole("heading", { name: "모집" });
  const menu = within(await channels());
  fireEvent.click(menu.getByRole("button", { name: "음성 1 채널 메뉴" }));
  fireEvent.click(menu.getByRole("link", { name: "권한 설정" }));

  fireEvent.click(await screen.findByRole("switch", { name: "비공개 채널" }));
  // 저장하면 통화가 끊기는 사람이 있다는 것을 미리 알린다.
  expect(screen.getByText(/저장하는 순간 통화에서 나갑니다/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "구름#0003 개인" }));
  expect(screen.queryByRole("group", { name: "메시지 쓰기" })).toBeNull();
  expect(screen.queryByText(/메시지를 쓸 수/)).toBeNull();
  fireEvent.click(
    within(screen.getByRole("group", { name: "채널 보기와 입장" })).getByRole(
      "button",
      { name: "허용" },
    ),
  );
  fireEvent.click(screen.getByRole("button", { name: "변경 저장" }));
  await screen.findByText("채널 권한을 저장했습니다.");
  expect(calls).toEqual([
    [
      "PUT /channels/c_2/permissions",
      {
        operation: "replace",
        version: empty.version,
        is_private: true,
        rules,
      },
    ],
  ]);
});

test("채널 생성이 가능해도 소유자가 아니면 설정을 요청하지 않는다", async () => {
  const get = vi.fn(() => Response.json(unconfigured));
  answers["GET " + permissionApi] = get;
  answers["GET /servers/s_1"] = () =>
    Response.json({
      ...detail,
      server: { ...detail.server, owner_user_id: "u_2" },
    });
  setup(permissionPath);
  await screen.findByText("서버 소유자만 채널 권한을 설정할 수 있습니다.");
  expect(get).not.toHaveBeenCalled();
});

test("첫 편집은 문자 기본값을 유지하고 응답 유실 뒤 자동 재전송 없이 최신 버전으로 초기화한다", async () => {
  permissionRoster();
  const rules = [
    { action: "read", audience: "everyone", target_id: null, allowed: true },
    { action: "write", audience: "everyone", target_id: null, allowed: true },
    { action: "write", audience: "user", target_id: "u_3", allowed: false },
  ];
  const newer = {
    ...unconfigured,
    configured: true,
    rules,
    version: "b".repeat(64),
  };
  answers["GET " + permissionApi] = () => Response.json(unconfigured);
  answers["PUT " + permissionApi] = () => {
    throw new TypeError("offline");
  };
  setup(permissionPath);
  fireEvent.click(
    await screen.findByRole("button", { name: "구름#0003 개인" }),
  );
  const write = () =>
    within(screen.getByRole("group", { name: "메시지 쓰기" })).getByRole(
      "button",
      { name: "거부" },
    );
  fireEvent.click(write());
  const save = () =>
    fireEvent.click(screen.getByRole("button", { name: "변경 저장" }));
  save();
  await screen.findByText(/저장 결과를 확인할 수 없습니다/);
  expect(calls).toEqual([
    [
      "PUT " + permissionApi,
      {
        operation: "replace",
        version: unconfigured.version,
        is_private: false,
        rules,
      },
    ],
  ]);
  expect(screen.queryByRole("button", { name: "변경 저장" })).toBeNull();
  answers["GET " + permissionApi] = () => Response.json(newer);
  answers["PUT " + permissionApi] = () => Response.json(unconfigured);
  fireEvent.click(screen.getByRole("button", { name: "다시 불러오기" }));
  await screen.findByText("변경 사항이 없습니다.");
  fireEvent.click(
    await screen.findByRole("button", { name: "구름#0003 개인" }),
  );
  await waitFor(() =>
    expect(write().getAttribute("aria-pressed")).toBe("true"),
  );
  fireEvent.click(screen.getByRole("button", { name: "초기화" }));
  save();
  await screen.findByText("채널 권한을 저장했습니다.");
  expect(calls[1]).toEqual([
    "PUT " + permissionApi,
    { operation: "reset", version: newer.version },
  ]);
  expect(calls).toHaveLength(2);
});

async function editPrivacy() {
  permissionRoster();
  answers["GET " + permissionApi] = () => Response.json(unconfigured);
  answers["GET /servers/s_1"] = () =>
    Response.json(contract("detail.response"));
  setup(permissionPath);
  fireEvent.click(await screen.findByRole("switch", { name: "비공개 채널" }));
}

test.each(["편집", "저장"])(
  "%s 중 서버 상세를 다시 불러오지 못해도 초안과 저장 결과를 유지한다",
  async (stage) => {
    await editPrivacy();
    let finish = () => {};
    const waiting = new Promise<void>((resolve) => (finish = resolve));
    const reply = vi.mocked(fetch).getMockImplementation()!;
    vi.mocked(fetch).mockImplementation(async (url, init) => {
      if (init?.method === "PUT") await waiting;
      return reply(url, init);
    });
    const rules = [
      { action: "read", audience: "everyone", target_id: null, allowed: false },
    ];
    answers["PUT " + permissionApi] = () =>
      Response.json({
        ...unconfigured,
        is_private: true,
        configured: true,
        rules,
        version: "b".repeat(64),
      });
    const save = () =>
      fireEvent.click(screen.getByRole("button", { name: "변경 저장" }));
    if (stage === "저장") save();
    answers["GET /servers/s_1"] = () =>
      Response.json({ code: "INTERNAL_ERROR" }, { status: 500 });
    fireEvent(window, new Event("visibilitychange"));
    const retry = await screen.findByRole("button", { name: "서버 다시 확인" });
    const privacy = () =>
      screen
        .getByRole("switch", { name: "비공개 채널" })
        .getAttribute("aria-checked");
    expect(privacy()).toBe("true");
    finish();
    const notice = "채널 권한을 저장했습니다.";
    if (stage === "저장") await screen.findByText(notice);
    answers["GET /servers/s_1"] = () =>
      Response.json(contract("detail.response"));
    fireEvent.click(retry);
    await waitFor(() => expect(retry.isConnected).toBe(false));
    expect(privacy()).toBe("true");
    if (stage === "편집") save();
    await screen.findByText(notice);
    expect(calls).toEqual([
      [
        "PUT " + permissionApi,
        {
          operation: "replace",
          version: unconfigured.version,
          is_private: true,
          rules,
        },
      ],
    ]);
  },
);

test.each(["계정 전환", "서버 접근 거부"])(
  "%s 시 이전 소유자의 편집 중인 권한과 대상 목록을 지운다",
  async (reason) => {
    await editPrivacy();
    if (reason === "계정 전환")
      act(() => setMember({ ...member, userId: "u_2" }));
    else {
      answers["GET /servers/s_1"] = () =>
        Response.json({ code: "FORBIDDEN" }, { status: 403 });
      fireEvent(window, new Event("visibilitychange"));
      await screen.findByText("이 서버에 접근할 수 없습니다.");
    }
    await waitFor(() => expect(screen.queryByRole("switch")).toBeNull());
    expect(screen.queryByText("구름#0003")).toBeNull();
    expect(screen.queryByRole("button", { name: "변경 저장" })).toBeNull();
    expect(calls).toEqual([]);
  },
);

test.each([
  [401, "LOGIN_REQUIRED", /로그인하면 채널 권한/],
  [403, "FORBIDDEN", /이 채널의 권한을 변경할 수 없습니다/],
] as const)(
  "저장 중 %i 응답을 받으면 명단과 저장 버튼을 숨긴다",
  async (status, code, notice) => {
    await editPrivacy();
    answers["PUT " + permissionApi] = () => Response.json({ code }, { status });
    fireEvent.click(screen.getByRole("button", { name: "변경 저장" }));
    await screen.findByText(notice);
    expect(screen.queryByText("구름#0003")).toBeNull();
    expect(screen.queryByRole("button", { name: "변경 저장" })).toBeNull();
  },
);

test.each([
  [422, { code: "INVALID_REQUEST" }, /대상이나 권한이 유효하지 않습니다/],
  [200, unconfigured, /저장 결과를 확인할 수 없습니다/],
] as const)(
  "저장 요청과 다른 결과(%i)는 다시 조회한 뒤 편집한다",
  async (status, body, notice) => {
    await editPrivacy();
    answers["PUT " + permissionApi] = () => Response.json(body, { status });
    fireEvent.click(screen.getByRole("button", { name: "변경 저장" }));
    await screen.findByText(notice);
    expect(screen.queryByRole("button", { name: "변경 저장" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "다시 불러오기" }));
    await screen.findByText("변경 사항이 없습니다.");
    expect(
      screen
        .getByRole("switch", { name: "비공개 채널" })
        .getAttribute("aria-checked"),
    ).toBe("false");
    expect(calls).toHaveLength(1);
  },
);

test.each([
  { channel_id: "c_3" },
  { version: "unknown" },
  {
    rules: [
      { action: "read", audience: "admin", target_id: null, allowed: true },
    ],
  },
  {
    configured: true,
    rules: [
      { action: "read", audience: "user", target_id: "other", allowed: true },
    ],
  },
  {
    configured: true,
    rules: Array(2).fill({
      action: "read",
      audience: "role",
      target_id: "r_11111111111111111111111111111111",
      allowed: true,
    }),
  },
])(
  "저장하면 규칙이 손실될 수 있는 잘못된 응답을 거절한다 %#",
  async (overrides) => {
    permissionRoster();
    answers["GET " + permissionApi] = () =>
      Response.json({ ...unconfigured, ...overrides });
    setup(permissionPath);
    await screen.findByText("권한 또는 대상 목록을 확인할 수 없습니다.");
    expect(screen.queryByRole("switch")).toBeNull();
  },
);

test("채널을 관리할 수 있는 사람에게만 채널 메뉴가 보이고 권한 설정은 서버 주인에게만 나온다", async () => {
  setup(serverPage);
  const menu = within(await channels());
  fireEvent.click(await menu.findByRole("button", { name: "모집 채널 메뉴" }));
  const actions = within(
    menu.getByRole("navigation", { name: "모집 채널 메뉴" }),
  );
  expect(
    actions.getByRole("link", { name: "권한 설정" }).getAttribute("href"),
  ).toBe("/screens/channel-settings?server_id=s_1&channel_id=c_1");
  // 밖을 누르면 닫히고 Esc로 닫으면 열었던 버튼으로 돌아간다.
  fireEvent.pointerDown(document.body);
  expect(menu.queryByRole("navigation", { name: "모집 채널 메뉴" })).toBeNull();
  cleanup();

  answers["GET /servers/s_1"] = () =>
    Response.json({
      ...detail,
      server: { ...detail.server, owner_user_id: "u_2" },
      can_create_channel: false,
    });
  setup(serverPage);
  const managed = within(await channels());
  fireEvent.click(
    await managed.findByRole("button", { name: "모집 채널 메뉴" }),
  );
  expect(managed.queryByRole("link", { name: "권한 설정" })).toBeNull();
  expect(managed.getByRole("button", { name: "채널 삭제" })).toBeTruthy();
  cleanup();

  // 이전 서버는 값을 보내지 않는다.
  const old = { ...detail };
  delete old.can_manage_channels;
  answers["GET /servers/s_1"] = () => Response.json(old);
  setup(serverPage);
  await within(await channels()).findByRole("link", { name: "모집" });
  expect(screen.queryByRole("button", { name: /채널 메뉴$/ })).toBeNull();
});

test("채널 이름을 바꾸면 목록을 다시 받고, 거절되면 창에 이유를 보여 준다", async () => {
  const saved = contract("channel-update.response");
  const body = contract("channel-update.request");
  let status = 403;
  answers["PATCH /channels/c_2"] = () => {
    if (status !== 200)
      return Response.json({ code: "FORBIDDEN", message: "" }, { status });
    answers["GET /servers/s_1"] = () =>
      Response.json({
        ...detail,
        channels: detail.channels.map((c: { channel_id: string }) =>
          c.channel_id === saved.channel_id ? { ...c, name: saved.name } : c,
        ),
      });
    return Response.json(saved);
  };
  setup(serverPage);
  const menu = within(await channels());
  fireEvent.click(
    await menu.findByRole("button", { name: "음성 1 채널 메뉴" }),
  );
  fireEvent.click(menu.getByRole("button", { name: "이름 바꾸기" }));
  const dialog = within(
    screen.getByRole("dialog", { name: "채널 이름 바꾸기" }),
  );
  const input = dialog.getByLabelText<HTMLInputElement>("채널 이름");
  expect(input.value).toBe("음성 1");
  fireEvent.change(input, { target: { value: body.name } });
  fireEvent.click(dialog.getByRole("button", { name: "저장" }));
  expect((await dialog.findByRole("alert")).textContent).toBe(
    "이 서버에서 할 수 없는 작업이에요.",
  );
  status = 200;
  fireEvent.click(dialog.getByRole("button", { name: "저장" }));
  await menu.findByRole("link", { name: body.name });
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(calls).toEqual([
    ["PATCH /channels/c_2", body],
    ["PATCH /channels/c_2", body],
  ]);
});

test("채널 이름을 그대로 써야 지울 수 있고, 보고 있던 채널을 지우면 서버의 첫 채널로 간다", async () => {
  let removed = false;
  answers["GET /servers/s_1"] = () =>
    Response.json({
      ...detail,
      channels: detail.channels.filter(
        (c: { channel_id: string }) => !removed || c.channel_id !== "c_3",
      ),
    });
  answers["DELETE /channels/c_3"] = () => {
    removed = true;
    return new Response(null, { status: 204 });
  };
  setup("/screens/channel-notice?server_id=s_1&channel_id=c_3");
  const menu = within(await channels());
  fireEvent.click(await menu.findByRole("button", { name: "공지 채널 메뉴" }));
  fireEvent.click(menu.getByRole("button", { name: "채널 삭제" }));
  const dialog = within(
    screen.getByRole("dialog", { name: "'공지' 채널을 지울까요?" }),
  );
  expect(dialog.getByText(/글이 모두 지워지고/)).toBeTruthy();
  expect(dialog.queryByText(/통화 중이에요/)).toBeNull();
  const submit = dialog.getByRole<HTMLButtonElement>("button", {
    name: "채널 삭제",
  });
  const input = dialog.getByRole("textbox");
  fireEvent.change(input, { target: { value: "공" } });
  expect(submit.disabled).toBe(true);
  // 맥에서 쓴 이름은 자모가 풀려 있을 수 있다.
  fireEvent.change(input, { target: { value: " 공지 ".normalize("NFD") } });
  expect(submit.disabled).toBe(false);
  fireEvent.click(submit);
  await screen.findByRole("heading", { name: "모집" });
  await waitFor(() =>
    expect(menu.queryByRole("link", { name: "공지" })).toBeNull(),
  );
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("서버의 첫 글 채널을 지워도 새 목록을 기다리지 않고 남은 채널을 연다", async () => {
  const without = () =>
    Response.json({
      ...detail,
      channels: detail.channels.filter(
        (c: { channel_id: string }) => c.channel_id !== "c_1",
      ),
    });
  let list: (answer: Response) => void = () => {};
  let removed: (answer: Response) => void = () => {};
  let requests = 0;
  answers["DELETE /channels/c_1"] = () => {
    requests++;
    answers["GET /servers/s_1"] = () => new Promise((done) => (list = done));
    return new Promise((done) => (removed = done));
  };
  setup(serverPage);
  await screen.findByRole("heading", { name: "모집" });
  const menu = within(await channels());
  fireEvent.click(menu.getByRole("button", { name: "모집 채널 메뉴" }));
  fireEvent.click(menu.getByRole("button", { name: "채널 삭제" }));
  const box = screen.getByRole("dialog");
  const dialog = within(box);
  fireEvent.change(dialog.getByRole("textbox"), { target: { value: "모집" } });
  const form = box.querySelector("form")!;
  fireEvent.submit(form);
  fireEvent.submit(form);

  // 지우는 동안 닫으면 같은 창을 다시 열어 또 지울 수 있다.
  await dialog.findByRole("button", { name: "지우는 중…" });
  expect(
    dialog.getByRole<HTMLButtonElement>("button", { name: "취소" }).disabled,
  ).toBe(true);
  expect(fireEvent(box, new Event("cancel", { cancelable: true }))).toBe(false);
  fireEvent.click(dialog.getByRole("button", { name: "닫기" }));
  expect(screen.getByRole("dialog")).toBe(box);
  expect(requests).toBe(1);

  removed(new Response(null, { status: 204 }));
  await screen.findByRole("heading", { name: "음성 1" });
  expect(location.search).toBe("?server_id=s_1&channel_id=c_2");
  expect(menu.queryByRole("link", { name: "모집" })).toBeNull();
  await act(async () => list(without()));
  expect(screen.getByRole("heading", { name: "음성 1" })).toBeTruthy();
  expect(screen.queryByText("채널을 찾을 수 없어요.")).toBeNull();
});

test.each([
  ["en-US", "모집 channel menu", "Rename channel", "Delete channel"],
  ["ja-JP", "모집チャンネルのメニュー", "チャンネル名を変更", "チャンネル削除"],
  ["zh-CN", "모집频道菜单", "重命名频道", "删除频道"],
])(
  "%s 화면에서는 채널 이름 말고 한국어가 남지 않는다",
  async (language, menuName, renameTitle, removeName) => {
    vi.spyOn(navigator, "language", "get").mockReturnValue(language);
    setup(serverPage);
    const open = async () =>
      fireEvent.click(await screen.findByRole("button", { name: menuName }));
    /** 눈에 보이는 글과 화면 읽기 프로그램이 읽는 이름을 모은다. */
    const words = (box: HTMLElement) =>
      [
        box.textContent,
        ...[...box.querySelectorAll("[aria-label]")].map((item) =>
          item.getAttribute("aria-label"),
        ),
      ]
        .join(" ")
        .replaceAll("모집", "");

    await open();
    const menu = screen.getByRole("navigation", { name: menuName });
    expect(words(menu)).not.toMatch(/[가-힣]/);
    fireEvent.click(within(menu).getAllByRole("button")[0]);
    const rename = screen.getByRole("dialog", { name: renameTitle });
    fireEvent.change(within(rename).getByRole("textbox"), {
      target: { value: "" },
    });
    fireEvent.submit(rename.querySelector("form")!);
    expect(words(rename)).not.toMatch(/[가-힣]/);
    fireEvent(rename, new Event("cancel", { cancelable: true }));

    await open();
    fireEvent.click(screen.getByRole("button", { name: removeName }));
    const remove = screen.getByRole("dialog");
    fireEvent.change(within(remove).getByRole("textbox"), {
      target: { value: "모집" },
    });
    answers["DELETE /channels/c_1"] = () =>
      Response.json({ code: "FORBIDDEN" }, { status: 403 });
    fireEvent.submit(remove.querySelector("form")!);
    await within(remove).findByRole("alert");
    expect(words(remove)).not.toMatch(/[가-힣]/);
  },
);

test("다른 사람이 채널 이름을 바꾸면 알림 설정도 다시 받는다", async () => {
  let settings = 0;
  // 실패로 두면 저절로 다시 부르는 것과 구분되지 않는다.
  const saved = JSON.parse(
    readFileSync(
      resolve(
        process.cwd(),
        "../contracts/account/notification-settings.response.json",
      ),
      "utf8",
    ),
  );
  answers["GET /me/notification-settings"] = () => {
    settings++;
    return Response.json(saved);
  };
  const look = () =>
    act(async () => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
      await new Promise((done) => setTimeout(done, 50));
    });
  setup(serverPage);
  await screen.findByRole("heading", { name: "모집" });
  await look();
  // 처음 연결할 때 받는 것은 세지 않는다.
  await look();
  settings = 0;
  await look();
  expect(settings).toBe(0);
  answers["GET /servers/s_1"] = () =>
    Response.json({
      ...detail,
      channels: detail.channels.map((c: { channel_id: string }) =>
        c.channel_id === "c_1" ? { ...c, name: "새 모집" } : c,
      ),
    });
  await look();
  await within(await channels()).findByRole("link", { name: "새 모집" });
  await waitFor(() => expect(settings).toBe(1));
  focusManager.setFocused(undefined);
});

test("통화 중인 음성 채널은 몇 명이 끊기는지 알리고, 지우지 못하면 창을 그대로 둔다", async () => {
  answers["GET /servers/s_1"] = () =>
    Response.json({
      ...detail,
      channels: detail.channels.map((c: { type: string }) =>
        c.type === "voice" ? { ...c, participants: 3, langs: ["ko"] } : c,
      ),
    });
  setup(serverPage);
  const menu = within(await channels());
  fireEvent.click(
    await menu.findByRole("button", { name: "음성 1 채널 메뉴" }),
  );
  fireEvent.click(menu.getByRole("button", { name: "채널 삭제" }));
  const dialog = within(screen.getByRole("dialog"));
  expect(dialog.getByText("지금 3명이 통화 중이에요.")).toBeTruthy();
  expect(dialog.queryByText(/글이 모두 지워지고/)).toBeNull();
  fireEvent.change(dialog.getByRole("textbox"), {
    target: { value: "음성 1" },
  });
  fireEvent.click(dialog.getByRole("button", { name: "채널 삭제" }));
  expect((await dialog.findByRole("alert")).textContent).toBe(
    "지워졌는지 확인하지 못했어요. 창을 닫고 목록을 확인해 주세요.",
  );
  fireEvent.click(dialog.getByRole("button", { name: "취소" }));
  expect(screen.queryByRole("dialog")).toBeNull();
});
