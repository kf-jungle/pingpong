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
import prefs from "../../../../contracts/account/notification-settings.response.json";
import me from "../../../../contracts/account/me.response.json";
import direct from "../../../../contracts/dm/create.response.json";
import group from "../../../../contracts/dm/group.response.json";
import list from "../../../../contracts/dm/list.response.json";
import created from "../../../../contracts/websocket/group-message.created.json";
import updated from "../../../../contracts/websocket/dm.updated.json";
import friends from "../../../../contracts/friend/friends.response.json";
import blocks from "../../../../contracts/friend/blocks.response.json";
import { App } from "../../App";
import { setGuest, useAccount } from "../account/account";
import * as roomApi from "../room/roomApi";
import { useSession } from "../room/session";

type Json = Record<string, unknown>;
type Reply = () => Response | Promise<Response>;
const message = (id: string, seq: string, text: string, channel = "c_9") => ({
  ...list.items[0].last_message,
  message_id: id,
  channel_id: channel,
  channel_seq: seq,
  text,
});
const room = (channel: string, fields: Json = {}) => ({
  ...direct,
  channel_id: channel,
  ...fields,
});
const jiwoo = group.members[2];
const empty = (status = 204) => new Response(null, { status });
const denied = (code: string, status: number) =>
  Response.json({ code }, { status });
const lost = () => Promise.reject(new TypeError("연결 끊김"));

// 실제 서버처럼 요청마다 지금 상태로 답한다. 시험은 상태나 한 경로의 답만 바꾼다.
let server: {
  dms: Json[];
  friends: Json[];
  blocks: Json[];
  messages: Json[];
  canWrite: boolean;
  muted: string[];
};
let replies: Record<string, Reply>;
let requests: { key: string; body?: Json }[];
let socket: { onopen?: () => void; onmessage?: (e: { data: string }) => void };
const sent = (key: string) => requests.filter((r) => r.key === key);

function answer(key: string, body?: Json): Response {
  const [method, path] = key.split(" ");
  const settings = () =>
    Response.json({
      ...prefs,
      user_id: me.user_id,
      targets: [],
      muted_dms: server.muted,
    });
  if (key === "GET /me") return Response.json(me);
  if (key === "GET /me/notification-settings") return settings();
  if (key === "PATCH /me/notification-settings") {
    server.muted = body?.mode === "MUTE" ? [body.channel_id as string] : [];
    return settings();
  }
  if (key === "GET /dms")
    return Response.json({ items: server.dms, next_before: null });
  if (key === "GET /friends") return Response.json({ items: server.friends });
  if (key === "GET /blocks") return Response.json({ items: server.blocks });
  if (path.startsWith("/blocks/")) {
    server.blocks = method === "PUT" ? blocks.items : [];
    server.canWrite = method !== "PUT";
    return empty();
  }
  if (path.endsWith("/messages") && method === "GET")
    return Response.json({
      items: server.messages,
      direct_can_write: server.canWrite,
      next_before: null,
      next_after: null,
      through: "9",
    });
  const found = server.dms.find(
    (dm) => path === "/dms/" + String(dm.channel_id),
  );
  if (found && method === "GET") return Response.json(found);
  return denied(path.startsWith("/dms/") ? "FORBIDDEN" : "NOT_FOUND", 403);
}

beforeEach(() => {
  server = {
    dms: [],
    friends: friends.items,
    blocks: [],
    messages: [],
    canWrite: true,
    muted: [],
  };
  replies = {};
  requests = [];
  socket = {};
  vi.stubEnv("DEV", false);
  vi.spyOn(roomApi, "currentRoomSession").mockResolvedValue({ state: "none" });
  vi.stubGlobal(
    "WebSocket",
    class {
      constructor() {
        return Object.assign(socket, { close: vi.fn() });
      }
    },
  );
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const key = init.method + " " + url.replace("/api/v1", "");
    const body = init.body
      ? (JSON.parse(init.body as string) as Json)
      : undefined;
    requests.push({ key, body });
    return replies[key] ? replies[key]() : answer(key, body);
  });
});
afterEach(async () => {
  cleanup();
  // 쓰는 화면이 없어진 캐시는 다음 차례에 지워진다. 앞 시험의 대화가 다음 시험에 남지 않게 기다린다.
  await new Promise((done) => setTimeout(done));
  useAccount.setState({ status: "checking" }, true);
  useSession.setState({ current: null });
  localStorage.clear();
  history.replaceState(null, "", "/");
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

async function open(path: string) {
  history.replaceState(null, "", path);
  render(<App />);
  // 로그인 확인 화면에도 main이 있어 작업 화면이 뜬 뒤에 찾는다.
  await screen.findByRole("navigation", { name: "메뉴" });
}
const main = () => within(screen.getByRole("main"));
const menu = () => within(screen.getByRole("navigation", { name: "메뉴" }));
const rows = () =>
  within(main().getByRole("list", { name: "대화 목록" }))
    .queryAllByRole("link")
    .map((link) => link.querySelector("strong")?.textContent);
const press = async (
  name: string | RegExp,
  scope = screen as ReturnType<typeof main>,
) => fireEvent.click(await scope.findByRole("button", { name }));
const dialog = async (name: string) =>
  within(await screen.findByRole("dialog", { name }));
async function connect() {
  await waitFor(() => expect(socket.onopen).toBeDefined());
  await act(async () => socket.onopen?.());
}
const receive = (event: unknown) =>
  act(async () => socket.onmessage?.({ data: JSON.stringify(event) }));
// 한 경로의 답을 붙잡아 두었다가 시험이 정한 때에 보낸다. 그 뒤의 요청은 지금 상태로 답한다.
function hold(key: string) {
  let release!: (response: Response) => void;
  replies[key] = () => {
    delete replies[key];
    return new Promise((resolve) => (release = resolve));
  };
  return async (response: Response) => {
    await waitFor(() => expect(release).toBeDefined());
    await act(async () => release(response));
  };
}
const incoming = (item: Json, type = "direct") => ({
  type: "message.created",
  data: { channel_type: type, message: item },
});

test("친구에게 메시지를 누르면 기존 대화로 이동하고 제목에 상대 이름을 보인다", async () => {
  server.dms = [direct];
  let finish!: (response: Response) => void;
  replies["POST /dms"] = () =>
    new Promise((resolve) => {
      finish = resolve;
    });
  await open("/screens/friends");
  await press("메시지", main());
  const waiting = await screen.findByRole("button", { name: "여는 중…" });
  expect(waiting.hasAttribute("disabled")).toBe(true);
  fireEvent.click(waiting);
  await act(async () => finish(Response.json(direct)));
  await screen.findByRole("heading", { name: "Emma #1183" });
  expect(location.pathname + location.search).toBe(
    "/screens/dm?channel_id=c_9",
  );
  expect(sent("POST /dms")).toEqual([
    { key: "POST /dms", body: { user_ids: ["u_2"] } },
  ]);
  await screen.findByLabelText("메시지 입력");
});

test("대화를 시작할 수 없으면 차단이라는 말 없이 알리고 화면을 옮기지 않는다", async () => {
  replies["POST /dms"] = () => denied("CANNOT_MESSAGE", 403);
  await open("/screens/friends");
  await press("메시지", main());
  const alert = await screen.findByRole("alert");
  expect(alert.textContent).toContain("이 사용자에게 메시지를 보낼 수 없어요.");
  expect(alert.textContent).not.toContain("차단");
  expect(location.pathname).toBe("/screens/friends");
});

test("새 글이 온 대화를 맨 위로 올리고 목록에 없던 대화는 다시 조회한다", async () => {
  server.dms = [
    room("c_8", {
      type: "group",
      name: "평일 스쿼드",
      last_message: message("m_8", "4", "어제 글", "c_8"),
    }),
    list.items[0],
  ];
  await open("/screens/dm");
  await main().findByText("민수: 어제 글");
  await connect();
  await waitFor(() => expect(sent("GET /dms").length).toBeGreaterThan(1));
  const before = sent("GET /dms").length;
  await receive(incoming(message("m_2", "2", "지금 들어와요")));
  await main().findByText("지금 들어와요");
  expect(rows()).toEqual(["Emma #1183", "평일 스쿼드"]);
  expect(
    menu().getAllByRole("link", { name: /Emma|평일/ })[0].textContent,
  ).toBe("EEmma #1183");
  // 늦게 온 이전 글은 마지막 글을 되돌리지 않는다.
  await receive(incoming(message("m_1", "1", "다음 판 갈까요?")));
  expect(main().getByText("지금 들어와요")).toBeTruthy();
  expect(sent("GET /dms").length).toBe(before);

  server.dms = [
    room("group_41", {
      type: "group",
      name: "새 그룹",
      last_message: created.data.message,
    }),
    ...server.dms,
  ];
  await receive(created);
  await main().findByText("해솔: 넷이서 시작할까요?");
  expect(rows()[0]).toBe("새 그룹");
});

test("더 보는 사이 같은 대화가 다시 와도 하나만 보인다", async () => {
  const other = room("c_8", { type: "group", name: "평일 스쿼드" });
  replies["GET /dms"] = () =>
    Response.json({ items: [list.items[0]], next_before: "c_9" });
  replies["GET /dms?before=c_9"] = () =>
    Response.json({ items: [list.items[0], other], next_before: null });
  await open("/screens/dm");
  await press("더 보기", main());
  await main().findByText("평일 스쿼드");
  expect(rows()).toEqual(["Emma #1183", "평일 스쿼드"]);
  expect(screen.queryByRole("button", { name: "더 보기" })).toBeNull();
});

test("목록을 다시 읽지 못해도 이미 본 목록은 남고 다시 시도할 수 있다", async () => {
  server.dms = list.items;
  await open("/screens/dm");
  await main().findByText("Emma #1183");
  replies["GET /dms"] = lost;
  await connect();
  await main().findByText(/대화 목록을 불러오지 못했어요/);
  expect(rows()).toEqual(["Emma #1183"]);
  delete replies["GET /dms"];
  await press("다시 시도", main());
  await waitFor(() => expect(main().queryByRole("alert")).toBeNull());
});

test("1:1 대화는 확인 없이 숨기고 목록으로 돌아가며 그룹은 먼저 확인한다", async () => {
  server.dms = [direct];
  replies["POST /dms/c_9/hide"] = () => {
    server.dms = [];
    return empty();
  };
  await open("/screens/dm?channel_id=c_9");
  await press("대화 더보기");
  await press("숨기기");
  await screen.findByText("목록에서 숨겼어요. 새 메시지가 오면 다시 보여요.");
  expect(location.pathname + location.search).toBe("/screens/dm");
  await main().findByText(/아직 나눈 대화가 없어요/);
  expect(screen.queryByRole("dialog")).toBeNull();
  cleanup();

  server.dms = [group];
  requests = [];
  await open("/screens/dm");
  await press("주말 스쿼드 숨기기");
  const ask = await dialog("이 그룹을 목록에서 숨길까요?");
  fireEvent.click(ask.getByRole("button", { name: "취소" }));
  expect(sent("POST /dms/c_9/hide")).toHaveLength(0);
  await press("주말 스쿼드 숨기기");
  await press("숨기기", await dialog("이 그룹을 목록에서 숨길까요?"));
  await waitFor(() => expect(rows()).toEqual([]));
});

test("숨기기 결과를 모르면 대화를 그대로 두고 같은 요청을 다시 보낼 수 있다", async () => {
  server.dms = [direct];
  replies["POST /dms/c_9/hide"] = lost;
  await open("/screens/dm?channel_id=c_9");
  await press("대화 더보기");
  await press("숨기기");
  const failed = await dialog("이 대화를 목록에서 숨길까요?");
  expect(failed.getByRole("alert").textContent).toBe(
    "결과를 확인하지 못했어요.",
  );
  expect(location.search).toBe("?channel_id=c_9");
  replies["POST /dms/c_9/hide"] = () => empty();
  await press("다시 시도", failed);
  await waitFor(() => expect(location.search).toBe(""));
});

test("전송이 거절되면 기록을 다시 읽어 입력창을 닫고 쓴 글은 남긴다", async () => {
  server.dms = [direct];
  replies["POST /channels/c_9/messages"] = () => {
    server.canWrite = false;
    return denied("FORBIDDEN", 403);
  };
  await open("/screens/dm?channel_id=c_9");
  const input = await screen.findByLabelText("메시지 입력");
  fireEvent.change(input, { target: { value: "들어와요" } });
  fireEvent.click(screen.getByRole("button", { name: "보내기" }));
  await waitFor(() =>
    expect(screen.queryByLabelText("메시지 입력")).toBeNull(),
  );
  expect(screen.getByText("들어와요")).toBeTruthy();
  expect(
    screen.getAllByText("이 대화에 메시지를 보낼 수 없어요."),
  ).toHaveLength(2);
  expect(screen.queryByRole("button", { name: "재전송" })).toBeNull();
  await press("삭제");
  expect(screen.queryByText("들어와요")).toBeNull();
});

test("대화에서 차단하면 입력창이 닫히고 해제하면 다시 열린다", async () => {
  server.dms = [direct];
  server.messages = [message("m_1", "1", "지난 글")];
  await open("/screens/dm?channel_id=c_9");
  await screen.findByLabelText("메시지 입력");
  await press("대화 더보기");
  await press("차단");
  const ask = await dialog("Emma #1183님을 차단할까요?");
  expect(ask.getByText(/상대에게 차단했다고 알리지 않아요/)).toBeTruthy();
  await press("차단", ask);
  await screen.findByText("차단한 사용자예요.");
  expect(screen.queryByLabelText("메시지 입력")).toBeNull();
  expect(screen.getByText("지난 글")).toBeTruthy();
  const notice = screen.getByText("차단한 사용자예요.").parentElement!;
  // 대화 목록 조회가 늦어 안내 단추가 먼저 사라져도 결과를 알린다.
  replies["GET /dms"] = () => new Promise(() => {});
  await press("차단 해제", within(notice) as ReturnType<typeof main>);
  await screen.findByLabelText("메시지 입력");
  expect(screen.getByText(/친구가 되려면 다시 요청해 주세요/)).toBeTruthy();
  expect(requests.map((r) => r.key)).toEqual(
    expect.arrayContaining(["PUT /blocks/u_2", "DELETE /blocks/u_2"]),
  );
});

test("볼 수 없는 대화는 이름과 단추를 보이지 않는다", async () => {
  replies["GET /channels/c_9/messages"] = () => denied("FORBIDDEN", 403);
  await open("/screens/dm?channel_id=c_9");
  await screen.findByText("이 대화를 볼 수 없어요.");
  expect(screen.getByRole("heading", { name: "개인 메시지" })).toBeTruthy();
  for (const name of ["숨기기", "차단", "나가기"])
    expect(screen.queryByRole("button", { name })).toBeNull();
});

test("그룹은 두 명부터 만들고 고른 친구와 이름을 보낸다", async () => {
  server.friends = [...friends.items, jiwoo];
  replies["POST /dms"] = () => {
    server.dms = [group];
    return Response.json(group, { status: 201 });
  };
  await open("/screens/dm-group");
  const create = () => screen.getByRole("button", { name: "그룹 만들기" });
  fireEvent.click(await screen.findByLabelText(/Emma/));
  expect(screen.getByText("1/9명")).toBeTruthy();
  expect(
    screen.getByText("한 명과는 친구 목록에서 대화를 시작해 주세요."),
  ).toBeTruthy();
  expect(create().hasAttribute("disabled")).toBe(true);
  fireEvent.click(screen.getByLabelText(/지우/));
  fireEvent.change(screen.getByLabelText(/그룹 이름/), {
    target: { value: " 주말 스쿼드 " },
  });
  fireEvent.click(create());
  fireEvent.click(create());
  await screen.findByRole("heading", { name: "주말 스쿼드" });
  expect(sent("POST /dms")).toEqual([
    {
      key: "POST /dms",
      body: { user_ids: ["u_2", "u_3"], name: "주말 스쿼드" },
    },
  ]);
});

test("그룹 만들기의 응답이 끊기면 다시 보내지 않고 목록을 다시 읽는다", async () => {
  server.friends = [...friends.items, jiwoo];
  replies["POST /dms"] = () => {
    server.dms = [group];
    return lost();
  };
  await open("/screens/dm-group");
  fireEvent.click(await screen.findByLabelText(/Emma/));
  fireEvent.click(screen.getByLabelText(/지우/));
  fireEvent.click(screen.getByRole("button", { name: "그룹 만들기" }));
  const alert = await screen.findByRole("alert");
  expect(alert.textContent).toContain(
    "만들어졌을 수 있어요. 목록을 확인해 주세요.",
  );
  await menu().findByRole("link", { name: /주말 스쿼드/ });
  expect(sent("POST /dms")).toHaveLength(1);
});

test("그룹 이름을 바꾸면 제목에 반영하고 비우면 참여자 이름으로 돌아간다", async () => {
  server.dms = [group];
  await open("/screens/dm?channel_id=c_9");
  for (const [value, title] of [
    ["평일 스쿼드", "평일 스쿼드"],
    ["  ", "Emma, 지우"],
  ]) {
    const name = value.trim() || null;
    replies["PATCH /dms/c_9"] = () => {
      server.dms = [{ ...group, name }];
      return Response.json(server.dms[0]);
    };
    await press("참여자 3명");
    await press("이름 바꾸기", await dialog("참여자 3명"));
    const edit = await dialog("그룹 이름 바꾸기");
    fireEvent.change(edit.getByLabelText("그룹 이름"), { target: { value } });
    await press("저장", edit);
    await screen.findByRole("heading", { name: title });
    fireEvent.click(
      (await dialog("참여자 3명")).getByRole("button", { name: "닫기" }),
    );
  }
  expect(sent("PATCH /dms/c_9").map((r) => r.body)).toEqual([
    { name: "평일 스쿼드" },
    { name: null },
  ]);
});

test("친구를 추가하기 전에 지난 대화가 보인다고 알리고 이미 있는 사람은 빼고 고른다", async () => {
  const haru = { ...jiwoo, user_id: "u_4", nickname: "하루" };
  server.dms = [group];
  server.friends = [...friends.items, haru];
  replies["POST /dms/c_9/members"] = () => denied("CANNOT_MESSAGE", 403);
  await open("/screens/dm?channel_id=c_9");
  await press("참여자 3명");
  await press("친구 추가", await dialog("참여자 3명"));
  const add = await dialog("친구 추가");
  fireEvent.click(await add.findByLabelText(/하루/));
  expect(add.queryByLabelText(/Emma/)).toBeNull();
  expect(
    add.getByText("새로 들어온 사람도 지난 대화를 모두 볼 수 있어요."),
  ).toBeTruthy();
  await press("추가", add);
  expect((await add.findByRole("alert")).textContent).toContain(
    "아무도 추가하지 않았어요",
  );
  replies["POST /dms/c_9/members"] = () => {
    server.dms = [{ ...group, members: [...group.members, haru] }];
    return Response.json(server.dms[0]);
  };
  await press("다시 시도", add);
  const people = await dialog("참여자 4명");
  expect(people.getByText(/하루/)).toBeTruthy();
  expect(sent("POST /dms/c_9/members").at(-1)?.body).toEqual({
    user_ids: ["u_4"],
  });
});

test("그룹에서 나가면 변경 알림이 응답보다 먼저 와도 목록으로 돌아간다", async () => {
  server.dms = [group];
  server.messages = [message("m_1", "1", "지난 글")];
  let finish!: () => void;
  replies["DELETE /dms/c_9/members/me"] = () => {
    server.dms = [];
    replies["GET /channels/c_9/messages"] = () => denied("FORBIDDEN", 403);
    return new Promise((resolve) => {
      finish = () => resolve(empty());
    });
  };
  await open("/screens/dm?channel_id=c_9");
  await screen.findByText("지난 글");
  await connect();
  await press("대화 더보기");
  await press("나가기");
  const ask = await dialog("이 그룹에서 나갈까요?");
  expect(ask.getByText(/내가 쓴 글은 남은 사람에게 계속 보여요/)).toBeTruthy();
  await press("나가기", ask);
  await waitFor(() => expect(finish).toBeDefined());
  await receive(updated);
  await screen.findByText("이 대화를 볼 수 없어요.");
  expect(screen.queryByText("지난 글")).toBeNull();
  expect(screen.queryByRole("heading", { name: "주말 스쿼드" })).toBeNull();
  await act(async () => finish());
  await screen.findByText("그룹에서 나갔어요.");
  expect(location.pathname + location.search).toBe("/screens/dm");
});

test("혼자 남은 그룹에서 나갈 때는 대화가 모두 지워진다고 알린다", async () => {
  server.dms = [{ ...group, name: null, members: [group.members[0]] }];
  await open("/screens/dm?channel_id=c_9");
  await screen.findByRole("heading", { name: "나만 남은 대화" });
  await press("대화 더보기");
  await press("나가기");
  const ask = await dialog("이 그룹에서 나갈까요?");
  expect(
    ask.getByText("마지막 참여자라 대화가 모두 삭제돼요. 되돌릴 수 없어요."),
  ).toBeTruthy();
  expect(sent("DELETE /dms/c_9/members/me")).toHaveLength(0);
});

test("다른 참여자가 이름을 바꾸면 열어 둔 제목이 새로고침 없이 바뀐다", async () => {
  server.dms = [group];
  await open("/screens/dm?channel_id=c_9");
  await screen.findByRole("heading", { name: "주말 스쿼드" });
  await connect();
  server.dms = [{ ...group, name: "평일 스쿼드" }];
  await receive(updated);
  await screen.findByRole("heading", { name: "평일 스쿼드" });
  await menu().findByRole("link", { name: /평일 스쿼드/ });
});

test.each([
  ["1:1", direct],
  ["그룹", group],
])("%s 대화의 알림만 끄고 다시 켠다", async (_, dm) => {
  server.dms = [dm];
  await open("/screens/dm?channel_id=c_9");
  await press("대화 더보기");
  const toggle = () =>
    screen.findByRole("button", { name: /알림 (끄기|켜기)/ });
  expect((await toggle()).getAttribute("aria-pressed")).toBe("false");
  fireEvent.click(await toggle());
  await waitFor(async () =>
    expect((await toggle()).getAttribute("aria-pressed")).toBe("true"),
  );
  fireEvent.click(await toggle());
  await waitFor(async () =>
    expect((await toggle()).getAttribute("aria-pressed")).toBe("false"),
  );
  expect(sent("PATCH /me/notification-settings").map((r) => r.body)).toEqual([
    { channel_id: "c_9", mode: "MUTE" },
    { channel_id: "c_9", mode: "INHERIT" },
  ]);
});

test("알림 끄기의 응답만 끊겨도 다시 시도할 때 반대로 켜지 않는다", async () => {
  server.dms = [direct];
  replies["PATCH /me/notification-settings"] = () => {
    server.muted = ["c_9"];
    return lost();
  };
  await open("/screens/dm?channel_id=c_9");
  await press("대화 더보기");
  await press("알림 끄기");
  const failed = await dialog("이 대화의 알림 설정을 바꿀까요?");
  // 그사이 다시 조회한 설정에는 이미 꺼져 있다.
  fireEvent.focus(window);
  delete replies["PATCH /me/notification-settings"];
  await press("다시 시도", failed);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(
    sent("PATCH /me/notification-settings").map((r) => r.body?.mode),
  ).toEqual(["MUTE", "MUTE"]);
  expect(
    screen
      .getByRole("button", { name: "알림 켜기" })
      .getAttribute("aria-pressed"),
  ).toBe("true");
});

test("로그아웃하면 이전 계정의 대화 목록을 지우고 로그인 단추만 보인다", async () => {
  server.dms = list.items;
  await open("/screens/dm");
  await main().findByText("Emma #1183");
  act(() => setGuest());
  await waitFor(() => expect(screen.queryAllByText(/Emma/)).toHaveLength(0));
  expect(
    main().getByRole("link", { name: "로그인" }).getAttribute("href"),
  ).toBe("/screens/login");
  const count = sent("GET /dms").length;
  await act(async () => {});
  expect(sent("GET /dms")).toHaveLength(count);
});

test("방에 있는 게스트에게는 방으로 돌아가기를 보인다", async () => {
  useSession.setState({
    current: {
      roomId: "r_1",
      participantId: "p_1",
      roomToken: "mock-room",
      livekitToken: "mock-call",
    },
  });
  replies["GET /me"] = () => denied("LOGIN_REQUIRED", 401);
  await open("/screens/dm");
  const links = await main().findAllByRole("link", { name: "방으로 돌아가기" });
  expect(links[0].getAttribute("href")).toBe("/rooms/current");
  expect(sent("GET /dms")).toHaveLength(0);
});

const fresh = room("group_41", {
  type: "group",
  name: "새 그룹",
  last_message: created.data.message,
});
test.each(["새 글이 오면", "소켓이 연결되면"])(
  "목록을 처음 받는 중에 %s 먼저 만들어진 응답을 버리고 다시 읽는다",
  async (event) => {
    server.dms = [direct];
    const old = hold("GET /dms");
    await open("/screens/dm");
    await waitFor(() => expect(sent("GET /dms")).toHaveLength(1));
    if (event === "새 글이 오면") await connect();
    server.dms = [fresh, direct];
    if (event === "새 글이 오면") await receive(created);
    else await connect();
    await waitFor(() => expect(sent("GET /dms").length).toBeGreaterThan(1));
    await old(Response.json({ items: [direct], next_before: null }));
    await waitFor(() => expect(rows()).toEqual(["새 그룹", "Emma #1183"]));
  },
);

test("제목을 처음 받는 중에 이름이 바뀌면 바뀐 이름을 보인다", async () => {
  server.dms = [];
  const old = hold("GET /dms/c_9");
  await open("/screens/dm?channel_id=c_9");
  await connect();
  server.dms = [{ ...group, name: "평일 스쿼드" }];
  await receive(updated);
  await old(Response.json(group));
  await screen.findByRole("heading", { name: "평일 스쿼드" });
});

test("대화를 처음 받는 중에 소켓이 연결되면 그사이 저장된 글도 보인다", async () => {
  server.dms = [direct];
  const old = hold("GET /channels/c_9/messages");
  await open("/screens/dm?channel_id=c_9");
  await waitFor(() =>
    expect(sent("GET /channels/c_9/messages")).toHaveLength(1),
  );
  server.messages = [message("m_1", "1", "연결 전에 온 글")];
  await connect();
  await waitFor(() =>
    expect(sent("GET /channels/c_9/messages")).toHaveLength(2),
  );
  await old(
    Response.json({
      items: [],
      direct_can_write: true,
      next_before: null,
      next_after: null,
      through: "0",
    }),
  );
  await screen.findByText("연결 전에 온 글");
});

test.each([
  ["나간", "나가기", "DELETE /dms/c_9/members/me", "이 그룹에서 나갈까요?"],
  ["숨긴", "숨기기", "POST /dms/c_9/hide", "이 그룹을 목록에서 숨길까요?"],
])(
  "%s 뒤 목록을 다시 읽지 못해도 그 그룹은 목록에서 빠진다",
  async (_, button, key, title) => {
    server.dms = [
      { ...group, last_message: message("m_1", "1", "그룹의 지난 글") },
      room("c_2"),
    ];
    await open("/screens/dm?channel_id=c_9");
    await menu().findByRole("link", { name: /주말 스쿼드/ });
    replies[key] = () => {
      replies["GET /dms"] = lost;
      return empty();
    };
    await press("대화 더보기");
    await press(button);
    await press(button, await dialog(title));
    await main().findByRole("button", { name: "다시 시도" });
    expect(rows()).toEqual(["Emma #1183"]);
    expect(screen.queryByText(/그룹의 지난 글/)).toBeNull();
  },
);

test("이름을 저장하는 중에는 창을 닫지 못해 거절된 이유를 놓치지 않는다", async () => {
  server.dms = [group];
  const reply = hold("PATCH /dms/c_9");
  await open("/screens/dm?channel_id=c_9");
  await press("참여자 3명");
  await press("이름 바꾸기", await dialog("참여자 3명"));
  const edit = await dialog("그룹 이름 바꾸기");
  fireEvent.change(edit.getByLabelText("그룹 이름"), {
    target: { value: "평일 스쿼드" },
  });
  await press("저장", edit);
  await edit.findByRole("button", { name: "저장하는 중…" });
  fireEvent.click(edit.getByRole("button", { name: "닫기" }));
  // Esc로 닫으려는 것도 막고, 이어서 눌러 브라우저가 닫으면 다시 연다.
  const shown = screen.getByRole<HTMLDialogElement>("dialog");
  expect(fireEvent(shown, cancel())).toBe(false);
  shown.open = false;
  fireEvent(shown, new Event("close"));
  expect(shown.open).toBe(true);
  await reply(denied("INVALID_REQUEST", 422));
  expect((await edit.findByRole("alert")).textContent).toContain(
    "사용할 수 없는 이름이에요",
  );
  expect(fireEvent(screen.getByRole("dialog"), cancel())).toBe(true);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});
const cancel = () => new Event("cancel", { cancelable: true });

test("대화 정보를 받지 못하면 제목 줄에서 다시 받는다", async () => {
  server.dms = [];
  replies["GET /dms/c_9"] = () => denied("INTERNAL_ERROR", 500);
  await open("/screens/dm?channel_id=c_9");
  const again = await screen.findByRole(
    "button",
    { name: "대화 정보 다시 받기" },
    { timeout: 3000 },
  );
  delete replies["GET /dms/c_9"];
  server.dms = [group];
  fireEvent.click(again);
  await screen.findByRole("heading", { name: "주말 스쿼드" });
  await press("대화 더보기");
  expect(screen.getByRole("button", { name: "나가기" })).toBeTruthy();
  expect(
    screen.queryByRole("button", { name: "대화 정보 다시 받기" }),
  ).toBeNull();
});

test("알림 끄기의 응답만 끊기면 취소해도 서버에 저장된 값을 보인다", async () => {
  server.dms = [direct];
  replies["PATCH /me/notification-settings"] = () => {
    server.muted = ["c_9"];
    return lost();
  };
  await open("/screens/dm?channel_id=c_9");
  await press("대화 더보기");
  await press("알림 끄기");
  await press("취소", await dialog("이 대화의 알림 설정을 바꿀까요?"));
  await waitFor(() =>
    expect(
      screen
        .getByRole("button", { name: "알림 켜기" })
        .getAttribute("aria-pressed"),
    ).toBe("true"),
  );
});

test("대화 관리는 더보기 안에서만 열리고 Esc와 바깥 클릭으로 닫힌다", async () => {
  server.dms = [direct];
  await open("/screens/dm?channel_id=c_9");
  const more = await screen.findByRole("button", { name: "대화 더보기" });
  const block = () => screen.queryByRole("button", { name: "차단" });
  expect(block()).toBeNull();
  fireEvent.click(more);
  expect(block()).toBeTruthy();
  fireEvent.keyDown(block()!, { key: "Escape" });
  expect(block()).toBeNull();
  expect(document.activeElement).toBe(more);
  fireEvent.click(more);
  fireEvent.pointerDown(document.body);
  expect(block()).toBeNull();
  expect(sent("POST /dms/c_9/hide")).toHaveLength(0);
});
