import { webcrypto } from "node:crypto";
import { useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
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
import commandList from "../../../../contracts/agent/commands.response.json";
import draftReply from "../../../../contracts/agent/message.create_room.response.json";
import volumeRequest from "../../../../contracts/agent/message.request.json";
import volumeReply from "../../../../contracts/agent/message.response.json";
import detail from "../../../../contracts/room/detail.response.json";
import authOk from "../../../../contracts/websocket/auth.ok.json";
import roomConfirm from "../../../../contracts/websocket/agent.confirm_request.create_room.json";
import gameConfirm from "../../../../contracts/websocket/agent.confirm_request.change_game.json";
import inviteConfirm from "../../../../contracts/websocket/agent.confirm_request.invite_friend.json";
import kickConfirm from "../../../../contracts/websocket/agent.confirm_request.remove_participant.json";
import termConfirm from "../../../../contracts/websocket/agent.confirm_request.json";
import termDone from "../../../../contracts/websocket/agent.reply.term.json";
import volumeDone from "../../../../contracts/websocket/agent.reply.json";
import createRoom from "../../../../contracts/websocket/client.command.create_room.json";
import listenCommand from "../../../../contracts/websocket/client.command.set_listen_lang.json";
import { App } from "../../App";
import { ApiError } from "../../shared/api/client";
import { setMember, useAccount } from "../account/account";
import * as accountApi from "../account/accountApi";
import { ChatComposer } from "../chat/ChatComposer";
import { emptyDraft, type Draft } from "../chat/mentionDraft";
import * as roomTerms from "../glossary/roomTerms";
import * as roomApi from "../room/roomApi";
import { useRoomSession } from "../room/roomSession";
import { useSession } from "../room/session";
import { closeAgentWindow, useAgentWindow } from "./agentWindow";
import { matchSlash } from "./slashCommands";

const member = {
  userId: "u_1",
  nickname: "연습회원",
  tag: "1234",
  email: null,
  hasPassword: false,
  speakLang: "ko" as const,
  listenLang: "ko" as const,
  aiProcessing: true,
};
const session = {
  roomId: authOk.data.room_id,
  participantId: authOk.data.participant_id,
  roomToken: "<room_token>",
  livekitToken: "<livekit_token>",
};
const messages = {
  room: `/api/v1/rooms/${session.roomId}/agent/messages`,
  home: "/api/v1/agent/messages",
};

type Sent = { method: string; path: string; body?: Record<string, unknown> };
let sent: Sent[] = [];
let socketSent: { type: string; data: Record<string, unknown> }[] = [];
let receive: (event: object) => void;
/** 방 소켓의 상태. 1이 아니면 닫히는 중이라 보낸 것이 버려진다. */
let ready = 1;
let answers: Record<string, () => Response | Promise<Response>> = {};

/** 명령이 실패해도 200이고 code로 구분한다. */
const replied = (reply: object) =>
  Response.json({
    command_id: "cmd_1",
    state: "rejected",
    name: null,
    values: null,
    code: null,
    text: null,
    ...reply,
  });
const question = {
  type: "agent.reply",
  data: {
    command_id: "cmd_7",
    state: "clarifying",
    name: "set_volume",
    values: null,
    code: null,
    text: "누구 소리를 줄일까요?",
  },
};

beforeEach(() => {
  sent = [];
  socketSent = [];
  ready = 1;
  answers = {
    "GET /api/v1/agent/commands": () => Response.json({ commands: listed }),
    "GET /api/v1/servers": () => Response.json({ items: [] }),
    "GET /api/v1/rooms": () => Response.json({ items: [], next_before: null }),
    [`GET /api/v1/rooms/${session.roomId}`]: () => Response.json(detail),
    [`POST ${messages.room}`]: () => Response.json(volumeReply),
    [`POST ${messages.home}`]: () => Response.json(draftReply),
  };
  vi.spyOn(accountApi, "fetchMe").mockResolvedValue(member);
  vi.spyOn(accountApi, "patchMe").mockResolvedValue(member);
  vi.spyOn(roomApi, "currentRoomSession").mockResolvedValue({ state: "none" });
  vi.spyOn(roomTerms, "listRoomTerms").mockResolvedValue([]);
  vi.stubEnv("DEV", false);
  vi.stubGlobal("crypto", webcrypto);
  vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
    const path = url.split("?")[0];
    const method = init.method ?? "GET";
    sent.push({
      method,
      path,
      body: init.body ? JSON.parse(String(init.body)) : undefined,
    });
    return (
      answers[`${method} ${path}`]?.() ?? new Response(null, { status: 204 })
    );
  });
  vi.stubGlobal(
    "WebSocket",
    class {
      get readyState() {
        return ready;
      }
      onmessage?: (event: MessageEvent) => void;
      onopen?: () => void;
      constructor() {
        receive = (event) =>
          this.onmessage?.(
            new MessageEvent("message", { data: JSON.stringify(event) }),
          );
        queueMicrotask(() => this.onopen?.());
      }
      send(raw: string) {
        const event = JSON.parse(raw);
        if (event.type === "auth") return receive(authOk);
        socketSent.push(event);
      }
      close = vi.fn();
    },
  );
});

afterEach(() => {
  cleanup();
  closeAgentWindow();
  useSession.setState({ current: null });
  useAccount.setState({ status: "checking" }, true);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  sessionStorage.clear();
  history.replaceState(null, "", "/");
});

const button = (name: string) =>
  screen.getByRole<HTMLButtonElement>("button", { name });
const posts = (path: string) =>
  sent.filter((it) => it.method === "POST" && it.path === path);
const emit = (...events: object[]) =>
  act(async () => events.forEach((event) => receive(event)));
const reply = () => useRoomSession.getState().agentReply;
const results = () =>
  socketSent
    .filter(({ type }) => type === "client.command_result")
    .map(({ data }) => data);

/** 방에 들어간 채로 앱을 연다. */
async function openApp(path: string, guest = false) {
  if (guest)
    vi.mocked(accountApi.fetchMe).mockRejectedValue(
      new ApiError("LOGIN_REQUIRED", 401),
    );
  else setMember(member);
  useSession.setState({ current: session });
  history.replaceState(null, "", path);
  render(<App />);
  await waitFor(() =>
    expect(useRoomSession.getState().mySettings).not.toBeNull(),
  );
}

const chat = vi.fn<(body: string) => void>();
const members = [{ userId: "u_2", nickname: "Jake", tag: "0001" }];
function Composer({ start = emptyDraft }: { start?: Draft }) {
  const [draft, change] = useState(start);
  return (
    <ChatComposer
      members={members}
      draft={draft}
      change={change}
      send={(body) => {
        chat(body);
        change(emptyDraft);
      }}
    />
  );
}
/** 채팅 입력창만 띄운다. 방 안이면 방에 연결된 앱을 함께 띄워 알림까지 본다. */
async function openChat({
  inRoom = true,
  start,
}: {
  inRoom?: boolean;
  start?: Draft;
} = {}) {
  chat.mockReset();
  setMember(member);
  if (inRoom) await openApp("/rooms/current");
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Composer start={start} />
    </QueryClientProvider>,
  );
}
const composer = () =>
  screen.getByLabelText<HTMLTextAreaElement>("메시지 입력");
function write(text: string) {
  fireEvent.change(composer(), { target: { value: text } });
}
const enter = () => fireEvent.keyDown(composer(), { key: "Enter" });

test.each([
  ["그냥 적은 명령", "/음량 Jake 40"],
  ["앞을 띄운 명령", "  \n/음량 Jake 40"],
  ["모르는 명령", "/아무거나"],
  ["빗금만", "/"],
  ["전각 빗금으로 적은 명령", "／音量 Jake 40"],
])("채팅 입력창의 %s은 채팅으로 올라가지 않는다", async (_, text) => {
  await openChat();
  await emit(question);
  write(text);
  fireEvent.submit(composer().form!);
  await waitFor(() => expect(posts(messages.room)).toHaveLength(1));
  expect(posts(messages.room)[0].body).toEqual({
    event_id: expect.any(String),
    command_id: null,
    text: text.trim(),
  });
  expect(chat).not.toHaveBeenCalled();
});

test("멘션을 넣은 명령도 채팅으로 올리지 않고, 사람은 이름으로 보낸다", async () => {
  await openChat({
    start: {
      text: "/음량 @Jake 40",
      mentions: [{ start: 4, end: 9, userId: "u_2" }],
    },
  });
  enter();
  await waitFor(() => expect(posts(messages.room)).toHaveLength(1));
  expect(posts(messages.room)[0].body?.text).toBe(volumeRequest.text);
  await waitFor(() => expect(composer().value).toBe(""));
  expect(chat).not.toHaveBeenCalled();
});

test("질문을 기다리는 중에도 보통 글은 채팅으로 보낸다", async () => {
  await openChat();
  await emit(question);
  write("2번으로 가자");
  enter();
  expect(chat).toHaveBeenCalledExactlyOnceWith("2번으로 가자");
  expect(posts(messages.room)).toEqual([]);
});

test("엔터를 두 번 눌러도 명령은 한 번만 보내고, 결과는 화면 아래 알림에 나온다", async () => {
  let finish!: (response: Response) => void;
  answers[`POST ${messages.room}`] = () =>
    new Promise((done) => {
      finish = done;
    });
  await openChat();
  write(volumeRequest.text);
  enter();
  enter();
  await waitFor(() => expect(posts(messages.room)).toHaveLength(1));
  expect(composer().value).toBe(volumeRequest.text);
  expect(
    within(composer().form!).getByRole<HTMLButtonElement>("button", {
      name: "보내기",
    }).disabled,
  ).toBe(true);
  await act(async () => finish(Response.json(volumeReply)));
  await waitFor(() => expect(composer().value).toBe(""));
  expect(posts(messages.room)).toHaveLength(1);
  expect(screen.getByText(volumeReply.text)).toBeTruthy();
});

test("모르는 명령은 입력창에 남고 까닭은 그 아래에만 나온다", async () => {
  const unknown = {
    command_id: "cmd_1",
    state: "rejected",
    name: null,
    values: null,
    code: "COMMAND_NOT_FOUND",
    text: "그런 명령은 없어요. /를 적으면 목록이 나와요.",
  };
  answers[`POST ${messages.room}`] = () => {
    // 같은 결과가 WebSocket으로 먼저 온다.
    receive({ type: "agent.reply", data: unknown });
    return Response.json(unknown);
  };
  await openChat();
  write("/아무거나");
  enter();
  const line = await screen.findByText(unknown.text);
  expect(composer().form?.contains(line)).toBe(true);
  expect(composer().value).toBe("/아무거나");
  // 고쳐 적기 시작하면 까닭을 지운다.
  write("/아무거");
  expect(screen.queryByText(unknown.text)).toBeNull();
});

test("보내지 못한 명령은 남겨 두고, 다시 보내면 같은 요청으로 보낸다", async () => {
  answers[`POST ${messages.room}`] = () => {
    throw new TypeError("network");
  };
  await openChat();
  write("/음량 Jake 40");
  enter();
  await screen.findByText("명령을 보내지 못했어요. 다시 보내 주세요.");
  expect(composer().value).toBe("/음량 Jake 40");
  answers[`POST ${messages.room}`] = () => Response.json(volumeReply);
  enter();
  await waitFor(() => expect(composer().value).toBe(""));
  const [first, second] = posts(messages.room);
  expect(second.body).toEqual(first.body);
  expect(chat).not.toHaveBeenCalled();
});

test("200자를 넘는 명령은 보내지 않고 남겨 둔다", async () => {
  await openChat();
  write("/용어 " + "가".repeat(200));
  enter();
  expect(screen.getByText("명령은 200자까지 보낼 수 있어요.")).toBeTruthy();
  expect(posts(messages.room)).toEqual([]);
  expect(chat).not.toHaveBeenCalled();
});

const listed = commandList.commands.filter(({ command }) =>
  ["set_volume", "create_room", "get_invite_code"].includes(command),
);
const commands = listed.map(({ command, names, usage }) => ({
  command,
  names,
  usage,
  inRoomOnly: command !== "create_room",
  hostOnly: command === "get_invite_code",
}));
test("`/` 목록은 적은 만큼, 지금 있는 곳에서 쓸 수 있는 것만 어느 언어로든 찾는다", () => {
  const found = (text: string, inRoom = true, isHost = inRoom) =>
    matchSlash(commands, text, { inRoom, isHost }).map(
      ({ command }) => command,
    );
  expect(found("/")).toEqual(["set_volume", "create_room", "get_invite_code"]);
  expect(found("/", true, false)).toEqual(["set_volume", "create_room"]);
  expect(found("/", false)).toEqual(["create_room"]);
  expect(found("  /음")).toEqual(["set_volume"]);
  expect(found("/VOL")).toEqual(["set_volume"]);
  expect(found("/コー")).toEqual(["get_invite_code"]);
  expect(found("/음량 ")).toEqual([]);
  expect(found("음량")).toEqual([]);
  expect(found("/초대")).toEqual([]);
});

test("`/` 목록은 방향키로 골라 채우고, Esc로 닫고, 눌러서도 고른다", async () => {
  await openChat();
  write("/");
  const list = await screen.findByRole("group", { name: "쓸 수 있는 명령" });
  const active = () =>
    document
      .getElementById(composer().getAttribute("aria-activedescendant") ?? "")
      ?.textContent?.trim();
  expect(active()).toBe("/음량 이름 0~200");
  fireEvent.keyDown(composer(), { key: "ArrowDown" });
  expect(active()).toBe("/방 배그 듀오");
  fireEvent.keyDown(composer(), { key: "ArrowUp" });
  fireEvent.keyDown(composer(), { key: "ArrowUp" });
  expect(active()).toBe("/코드");
  fireEvent.keyDown(composer(), { key: "Tab" });
  expect(composer().value).toBe("/코드 ");
  expect(list.isConnected).toBe(false);

  write("/음");
  enter();
  expect(composer().value).toBe("/음량 ");
  write("/방");
  fireEvent.click(button("/방 배그 듀오"));
  expect(composer().value).toBe("/방 ");
  write("/");
  fireEvent.keyDown(composer(), { key: "Escape" });
  expect(screen.queryByRole("group", { name: "쓸 수 있는 명령" })).toBeNull();
  expect(posts(messages.room)).toEqual([]);

  // 방장만 쓰는 명령은 방장이 아니게 되면 바로 감춘다.
  write("/코");
  expect(button("/코드")).toBeTruthy();
  act(() =>
    useRoomSession.setState(({ room }) => ({
      room: room && { ...room, hostParticipantId: "p_2" },
    })),
  );
  expect(screen.queryByRole("button", { name: "/코드" })).toBeNull();

  // 뒤에 적을 값이 없는 명령은 끝까지 적고 엔터를 누르면 바로 보낸다.
  write("/코드");
  enter();
  await waitFor(() => expect(posts(messages.room)).toHaveLength(1));
});

test("목록을 불러오지 못해도 명령을 적어 보낼 수 있다", async () => {
  answers["GET /api/v1/agent/commands"] = () =>
    Response.json({ code: "INTERNAL_ERROR" }, { status: 500 });
  await openChat();
  write("/코드");
  enter();
  await waitFor(() => expect(posts(messages.room)).toHaveLength(1));
});

test("글로 낸 명령과 말로 낸 명령의 결과가 같은 자리에 같은 모양으로 들어간다", async () => {
  await openChat();
  write(volumeRequest.text);
  enter();
  await waitFor(() => expect(reply()).not.toBeNull());
  const typed = reply();
  await emit({
    ...volumeDone,
    data: { ...volumeDone.data, command_id: "cmd_voice" },
  });
  expect(reply()).toEqual({ ...typed, commandId: "cmd_voice" });
});

test("두 길로 온 같은 결과는 한 번만 쓰고, 끝난 확인 창을 늦은 응답이 다시 열지 않는다", async () => {
  let finish!: (response: Response) => void;
  answers[`POST ${messages.room}`] = () =>
    new Promise((done) => {
      finish = done;
    });
  await openChat();
  write("/용어 눕혔다 = 기절");
  enter();
  await waitFor(() => expect(posts(messages.room)).toHaveLength(1));
  const untranslated = {
    ...termConfirm.data,
    values: { ...termConfirm.data.values, translations: null },
  };
  await emit({ ...termConfirm, data: untranslated }, termConfirm);
  const card = screen.getByRole("region", { name: "용어 바꾸기 확인" });
  expect(card.textContent).toContain("knocked");
  await emit(termDone);
  const done = reply();
  await act(async () =>
    finish(replied({ ...untranslated, state: "needs_confirm" })),
  );
  await waitFor(() => expect(composer().value).toBe(""));
  expect(screen.queryByRole("region", { name: "용어 바꾸기 확인" })).toBeNull();
  await emit(termDone);
  expect(reply()).toBe(done);
});

const openWindow = async () =>
  fireEvent.click(await screen.findByRole("button", { name: "AI" }));
const panel = () =>
  within(screen.getByRole("complementary", { name: "PingPong AI" }));
const field = () =>
  panel().getByRole<HTMLInputElement>("textbox", { name: "AI에게 보낼 글" });
function say(text: string) {
  fireEvent.change(field(), { target: { value: text } });
  fireEvent.submit(field().form!);
}

test("게스트도 통화 화면에서 AI 창을 열고, 말로 시작한 질문에 글로 답한다", async () => {
  await openApp("/rooms/current", true);
  await emit(question);
  expect(screen.getByText(question.data.text)).toBeTruthy();
  await openWindow();
  // 창이 열려 있으면 화면 아래 알림에 겹쳐 보이지 않는다.
  expect(screen.getAllByText(question.data.text)).toHaveLength(1);
  expect(panel().getByText(question.data.text)).toBeTruthy();
  say("2번");
  await waitFor(() => expect(posts(messages.room)).toHaveLength(1));
  expect(posts(messages.room)[0].body).toMatchObject({
    command_id: question.data.command_id,
    text: "2번",
  });
  expect(await panel().findByText(volumeReply.text)).toBeTruthy();
  expect(panel().getByText("2번")).toBeTruthy();
  // 질문이 끝났으므로 다음 글은 새 명령이다.
  say("영어로 들을래");
  await waitFor(() => expect(posts(messages.room)).toHaveLength(2));
  expect(posts(messages.room)[1].body?.command_id).toBeNull();
});

test("회원은 통화 중에 다른 화면에서도 AI 창으로 명령한다", async () => {
  await openApp("/screens/friends");
  await openWindow();
  say("Jake 소리 반으로 줄여 줘");
  expect(await panel().findByText(volumeReply.text)).toBeTruthy();
  expect(posts(messages.home)).toEqual([]);
});

test("AI 창의 `/` 목록은 Esc로 목록만 닫고, 방 밖에서는 방 만들기만 보여 준다", async () => {
  history.replaceState(null, "", "/screens/home");
  render(<App />);
  await openWindow();
  const input = panel().getByLabelText("만들고 싶은 방");
  fireEvent.change(input, { target: { value: "/" } });
  const list = await panel().findByRole("group", { name: "쓸 수 있는 명령" });
  expect(list.textContent?.trim()).toBe("/방 배그 듀오");
  fireEvent.keyDown(input, { key: "Escape" });
  expect(list.isConnected).toBe(false);
  expect(panel().getByLabelText("만들고 싶은 방")).toBe(input);
  fireEvent.keyDown(input, { key: "Escape" });
  expect(input.isConnected).toBe(false);
});

test("AI 창에서 보내지 못한 글은 같은 요청으로 다시 보낸다", async () => {
  answers[`POST ${messages.room}`] = () => {
    throw new TypeError("network");
  };
  await openApp("/rooms/current");
  await openWindow();
  say("Jake 소리 반으로 줄여 줘");
  await panel().findByText("보내지 못했어요.");
  answers[`POST ${messages.room}`] = () => Response.json(volumeReply);
  fireEvent.click(button("다시 시도"));
  expect(await panel().findByText(volumeReply.text)).toBeTruthy();
  const [first, second] = posts(messages.room);
  expect(second.body).toEqual(first.body);
});

test("응답이 끊겨도 결과가 이미 왔으면 보내지 못했다고 하지 않는다", async () => {
  answers[`POST ${messages.room}`] = () => {
    act(() => receive(volumeDone));
    throw new TypeError("network");
  };
  await openApp("/rooms/current");
  await openWindow();
  say("Jake 소리 반으로 줄여 줘");
  expect(await panel().findByText(volumeDone.data.text)).toBeTruthy();
  await waitFor(() => expect(field().disabled).toBe(false));
  expect(panel().queryByText("보내지 못했어요.")).toBeNull();
});

test("응답이 끊겼을 때 온 것이 앞 질문이 끝났다는 알림뿐이면 다시 시도할 수 있다", async () => {
  await openApp("/rooms/current");
  await openWindow();
  await emit(question);
  answers[`POST ${messages.room}`] = () => {
    act(() =>
      receive({
        ...question,
        data: {
          ...question.data,
          state: "cancelled",
          code: "CONFIRM_EXPIRED",
          text: null,
        },
      }),
    );
    throw new TypeError("network");
  };
  say("영어로 들을래");
  await panel().findByText("보내지 못했어요.");
  expect(panel().getByText("영어로 들을래")).toBeTruthy();
});

test("AI 창에서 읽은 결과는 창을 닫아도 다시 뜨지 않고, 답하지 않은 질문은 남는다", async () => {
  await openApp("/rooms/current");
  await openWindow();
  await emit(volumeDone);
  fireEvent.click(button("PingPong AI 닫기"));
  expect(screen.queryByText(volumeDone.data.text)).toBeNull();
  await openWindow();
  await emit(question);
  fireEvent.click(button("PingPong AI 닫기"));
  expect(screen.getByText(question.data.text)).toBeTruthy();
});

test("조합 중에 누른 Esc는 AI 창을 닫지 않는다", async () => {
  await openApp("/rooms/current");
  await openWindow();
  const input = field();
  fireEvent.change(input, { target: { value: "영어로" } });
  fireEvent.keyDown(input, { key: "Escape", keyCode: 229 });
  expect(field().value).toBe("영어로");
});

test("목록을 고르는 사이 방장이 바뀌어도 남은 명령을 고른다", async () => {
  await openApp("/rooms/current");
  await openWindow();
  const input = field();
  fireEvent.change(input, { target: { value: "/" } });
  await panel().findByRole("group", { name: "쓸 수 있는 명령" });
  fireEvent.keyDown(input, { key: "ArrowUp" });
  act(() =>
    useRoomSession.setState(({ room }) => ({
      room: room && { ...room, hostParticipantId: "p_9" },
    })),
  );
  fireEvent.keyDown(input, { key: "Enter" });
  expect(input.value).toBe("/방 ");
});

test("확인으로 넘어간 명령은 늦게 온 앞 질문으로 되돌아가지 않는다", async () => {
  const { command_id } = roomConfirm.data;
  const late = { ...question.data, command_id, name: "create_room" };
  answers[`POST ${messages.room}`] = () => {
    act(() => receive(roomConfirm));
    return Response.json(late);
  };
  await openApp("/rooms/current");
  await openWindow();
  say("방 만들어 줘");
  await waitFor(() =>
    expect(useAgentWindow.getState().turn?.status).toBe("answered"),
  );
  await emit({ ...question, data: late });
  expect(screen.getByRole("region", { name: "방 만들기 확인" })).toBeTruthy();
  expect(screen.queryByText(question.data.text)).toBeNull();
});

const confirms = () =>
  socketSent.filter(({ type }) => type === "agent.confirm");
test("방 만들기 확인은 채워질 값까지 보여 주고, 두 번 눌러도 답을 한 번만 보낸다", async () => {
  answers[`POST ${messages.room}`] = () => Response.json(draftReply);
  await openApp("/rooms/current");
  await openWindow();
  say("배그 듀오 방 만들어 줘");
  const card = await panel().findByRole("region", { name: "방 만들기 확인" });
  await emit(roomConfirm);
  expect(
    [...card.querySelectorAll("dl > div")].map((row) => row.textContent),
  ).toEqual([
    "방 이름배그 듀오",
    "게임배틀그라운드",
    "인원2명",
    "공개 범위비공개 · 초대만",
  ]);
  const yes = button("나가고 만들기");
  fireEvent.click(yes);
  fireEvent.click(yes);
  fireEvent.click(button("취소"));
  expect(confirms()).toEqual([
    { type: "agent.confirm", data: { command_id: "cmd_5", answer: "yes" } },
  ]);
});

test("초대를 취소하면 아니요만 보내고 아무것도 바꾸지 않는다", async () => {
  await openApp("/rooms/current");
  await emit(inviteConfirm);
  const card = within(screen.getByRole("region", { name: "친구 초대 확인" }));
  expect(card.getByText(inviteConfirm.data.text)).toBeTruthy();
  expect(card.getByText("Mina#0427")).toBeTruthy();
  const before = sent.length;
  fireEvent.click(card.getByRole("button", { name: "취소" }));
  expect(confirms()).toEqual([
    { type: "agent.confirm", data: { command_id: "cmd_6", answer: "no" } },
  ]);
  expect(sent).toHaveLength(before);
  expect(useSession.getState().current).toBe(session);
});

test("내보내기 확인은 정한 사람과 바뀌는 초대를 알리고, 두 번 눌러도 한 번만 답한다", async () => {
  await openApp("/rooms/current");
  await emit(kickConfirm);
  const card = within(screen.getByRole("region", { name: "내보내기 확인" }));
  expect(card.getByText("Alex 님을 내보낼까요?")).toBeTruthy();
  expect(card.getByText(/초대 링크와 방 코드도 바뀌어요/)).toBeTruthy();
  expect(confirms()).toEqual([]);
  const yes = card.getByRole("button", { name: "내보내기" });
  fireEvent.click(yes);
  fireEvent.click(yes);
  expect(confirms()).toEqual([
    { type: "agent.confirm", data: { command_id: "cmd_9", answer: "yes" } },
  ]);
});

test("회원을 내보낼 때는 초대가 바뀐다고 하지 않는다", async () => {
  await openApp("/rooms/current");
  const { data } = kickConfirm;
  await emit({
    ...kickConfirm,
    data: { ...data, values: { ...data.values, changes_invite: false } },
  });
  const card = within(screen.getByRole("region", { name: "내보내기 확인" }));
  expect(card.queryByText(/초대 링크/)).toBeNull();
});

test("게임 바꾸기 확인은 지금 게임과 바꿀 게임을 함께 보여 준다", async () => {
  await openApp("/rooms/current");
  await emit(gameConfirm);
  const region = screen.getByRole("region", { name: "게임 바꾸기 확인" });
  expect(
    [...region.querySelectorAll("dl > div")].map((row) => row.textContent),
  ).toEqual(["지금 게임배틀그라운드", "바꿀 게임발로란트"]);
  fireEvent.click(within(region).getByRole("button", { name: "취소" }));
  expect(confirms()).toEqual([
    { type: "agent.confirm", data: { command_id: "cmd_10", answer: "no" } },
  ]);
});

test("화면 언어가 영어면 명령 목록과 확인 창도 영어로 나온다", async () => {
  vi.spyOn(navigator, "language", "get").mockReturnValue("en-US");
  await openApp("/rooms/current");
  fireEvent.click(button("AI"));
  const input = screen.getByLabelText("Message to AI");
  fireEvent.change(input, { target: { value: "/" } });
  const list = await screen.findByRole("group", {
    name: "Available commands",
  });
  expect(list.textContent).toContain("/volume");
  expect(list.textContent).not.toMatch(/[가-힣]/);
  fireEvent.change(input, { target: { value: "" } });

  await emit(gameConfirm);
  const region = screen.getByRole("region", { name: "Confirm game change" });
  expect(
    [...region.querySelectorAll("dt, dd, button")].map((it) => it.textContent),
  ).toEqual([
    "Current game",
    "PUBG",
    "New game",
    "VALORANT",
    "Cancel",
    "Change",
  ]);
});

const moving = {
  ...createRoom,
  data: {
    ...createRoom.data,
    command_id: "cmd_9f0c5a9e5d5b4c0e9f6e0a3f0f6f9a01",
  },
};
const leavePath = `/api/v1/rooms/${session.roomId}/participants/me`;
const moves = () =>
  sent
    .filter(
      ({ method, path }) =>
        path === leavePath || (method === "POST" && path === "/api/v1/rooms"),
    )
    .map(({ method, path }) => `${method} ${path}`);

test("새 방은 답을 먼저 보내고, 나간 뒤에 명령 번호로 정한 요청 ID로 한 번만 만든다", async () => {
  let sentBeforeLeaving: unknown[] = [];
  answers[`DELETE ${leavePath}`] = () => {
    sentBeforeLeaving = results();
    return new Response(null, { status: 204 });
  };
  answers["POST /api/v1/rooms"] = () =>
    Response.json({
      room_id: "r_new",
      participant_id: "p_new",
      room_token: "<new_token>",
      livekit_token: "<livekit_token>",
      invite_url: "https://example.test/i/new-link",
    });
  await openApp("/screens/friends");
  await emit(moving, moving);
  await waitFor(() =>
    expect(useSession.getState().current?.roomId).toBe("r_new"),
  );
  expect(sentBeforeLeaving[0]).toMatchObject({
    command_id: moving.data.command_id,
    ok: true,
    values: null,
    code: null,
  });
  expect(moves()).toEqual([`DELETE ${leavePath}`, "POST /api/v1/rooms"]);
  expect(posts("/api/v1/rooms")[0].body).toMatchObject({
    request_id: "9f0c5a9e-5d5b-4c0e-9f6e-0a3f0f6f9a01",
    name: "배그 듀오",
    game: "pubg",
    capacity: 2,
    visibility: "private",
    nickname: member.nickname,
  });
  await waitFor(() => expect(location.pathname).toBe("/rooms/current"));
});

test.each(["게스트", "만들기 실패"])(
  "바로 만들지 못하면(%s) 방 만들기 창에 초안을 채운다",
  async (reason) => {
    answers["POST /api/v1/rooms"] = () =>
      Response.json({ code: "INTERNAL_ERROR" }, { status: 500 });
    await openApp("/rooms/current", reason === "게스트");
    await emit(moving);
    await screen.findByRole("dialog", { name: "임시방 만들기" });
    expect(location.pathname).toBe("/rooms/new");
    expect(moves()).toHaveLength(reason === "게스트" ? 1 : 2);
    expect(history.state?.usr?.draft ?? history.state).toMatchObject({
      name: "배그 듀오",
      game: "pubg",
      capacity: 2,
      visibility: "private",
    });
  },
);

test("연결이 닫히는 중이라 서버에 알리지 못하면 방에서 나가지 않는다", async () => {
  await openApp("/rooms/current");
  ready = 2;
  await emit(moving);
  expect(results()).toEqual([]);
  expect(moves()).toEqual([]);
  expect(useSession.getState().current).toBe(session);
});

test("지금 방에서 나가지 못하면 그대로 머물고 새 방을 만들지 않는다", async () => {
  answers[`DELETE ${leavePath}`] = () =>
    Response.json({ code: "INTERNAL_ERROR" }, { status: 500 });
  await openApp("/rooms/current");
  await emit(moving);
  const failed = "지금 방에서 나가지 못해 새 방을 만들지 않았어요.";
  await screen.findByText(failed);
  // 서버는 명령을 받았다는 답만 듣고 끝났다고 알린다.
  const { command_id } = moving.data;
  await emit({
    type: "agent.reply",
    data: {
      command_id,
      state: "done",
      name: "create_room",
      values: null,
      code: null,
      text: "새 방으로 옮길게요.",
    },
  });
  expect(screen.getByText(failed)).toBeTruthy();
  expect(useSession.getState().current).toBe(session);
  expect(moves()).toEqual([`DELETE ${leavePath}`]);
});

const settingsPath = `/api/v1/rooms/${session.roomId}/participants/me/settings`;
test.each([true, false])(
  "듣는 언어 명령은 설정 버튼과 같은 길로 한 번 저장하고 결과를 알린다 (저장됨: %s)",
  async (saved) => {
    answers[`PATCH ${settingsPath}`] = () =>
      saved
        ? Response.json({ ...detail.my_settings, listen_lang: "en" })
        : Response.json({ code: "INVALID_REQUEST" }, { status: 422 });
    await openApp("/rooms/current");
    await emit(listenCommand, listenCommand);
    await waitFor(() => expect(results()).toHaveLength(2));
    const [first, second] = results();
    expect(first).toMatchObject({
      command_id: listenCommand.data.command_id,
      ok: saved,
      values: null,
      code: saved ? null : "RESULT_UNKNOWN",
    });
    expect(second).toEqual(first);
    expect(sent.filter(({ method }) => method === "PATCH")).toMatchObject([
      { path: settingsPath, body: { listen_lang: "en" } },
    ]);
  },
);

/** 방 밖의 회원이 채팅에서 낸 명령의 결과를 AI 창에서 본다. */
async function commandOutside(response: Response) {
  answers[`POST ${messages.home}`] = () => response;
  history.replaceState(null, "", "/screens/home");
  render(<App />);
  await screen.findByRole("button", { name: "AI" });
  await openChat({ inRoom: false });
  write("/방 배그 듀오");
  enter();
}

test("방 밖의 채팅에서 만든 방 초안은 AI 창에서 이어서 확인한다", async () => {
  await commandOutside(Response.json(draftReply));
  await screen.findByText("이렇게 만들까요?");
  expect(panel().getByText("/방 배그 듀오")).toBeTruthy();
  expect(panel().getByLabelText<HTMLInputElement>("방 이름").value).toBe(
    draftReply.values.name,
  );
  expect(composer().value).toBe("");
  expect(posts("/api/v1/rooms")).toEqual([]);
  expect(chat).not.toHaveBeenCalled();
});

test("방 밖의 답을 기다리는 사이 AI 창에서 다른 글을 보냈으면 둘 다 잃지 않는다", async () => {
  const waiting: ((response: Response) => void)[] = [];
  answers[`POST ${messages.home}`] = () =>
    new Promise((answer) => waiting.push(answer));
  history.replaceState(null, "", "/screens/home");
  render(<App />);
  await openChat({ inRoom: false });
  write("/방 배그 듀오");
  enter();
  await waitFor(() => expect(waiting).toHaveLength(1));
  const other = {
    text: "발로 듀오",
    eventId: "e_2",
    commandId: null,
    status: "waiting" as const,
  };
  act(() => useAgentWindow.setState({ open: true, turn: other }));
  await act(async () => waiting[0](Response.json(draftReply)));
  await screen.findByText(/초안을 보여 주지 못했어요/);
  expect(composer().value).toBe("/방 배그 듀오");
  expect(useAgentWindow.getState().turn).toBe(other);
});

test.each([
  ["AI_FAILED", "초안을 만들지 못했어요."],
  [
    "AI_LIMIT_REACHED",
    "오늘 쓸 수 있는 AI 횟수를 다 썼어요. 내일 다시 쓸 수 있어요.",
  ],
])("방 밖의 명령이 %s로 실패하면 AI 창에서 알린다", async (code, text) => {
  await commandOutside(replied({ code }));
  expect(await panelText(text)).toBeTruthy();
});
const panelText = async (text: string) => {
  await screen.findByRole("complementary", { name: "PingPong AI" });
  return panel().findByText(text);
};

test("방 밖의 명령에 동의가 필요하면 동의를 받고 같은 글을 다시 보낸다", async () => {
  await commandOutside(replied({ code: "CONSENT_REQUIRED" }));
  await screen.findByRole("dialog", { name: "AI 처리 동의 필요" });
  answers[`POST ${messages.home}`] = () => Response.json(draftReply);
  fireEvent.click(button("동의하고 계속하기"));
  await screen.findByText("이렇게 만들까요?");
  expect(posts(messages.home).map(({ body }) => body?.text)).toEqual([
    "/방 배그 듀오",
    "/방 배그 듀오",
  ]);
});

test("방에서만 되는 명령을 방 밖에서 적으면 글을 남기고 까닭을 보여 준다", async () => {
  const text = "방에 들어간 뒤에 쓸 수 있어요.";
  await commandOutside(replied({ code: "INVALID_REQUEST", text }));
  expect(composer().form?.contains(await screen.findByText(text))).toBe(true);
  expect(composer().value).toBe("/방 배그 듀오");
  expect(
    screen.queryByRole("complementary", { name: "PingPong AI" }),
  ).toBeNull();
});
