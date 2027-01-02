import { webcrypto } from "node:crypto";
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
import draftRequest from "../../../../contracts/agent/draft.request.json";
import draftResponse from "../../../../contracts/agent/draft.response.json";
import { App } from "../../App";
import { ApiError } from "../../shared/api/client";
import { currentMember, setMember, useAccount } from "../account/account";
import * as accountApi from "../account/accountApi";
import * as roomApi from "../room/roomApi";
import { useSession } from "../room/session";

const member = {
  userId: "u_1",
  nickname: "연습회원",
  tag: "1234",
  email: null,
  hasPassword: false,
  speakLang: "ko" as const,
  listenLang: "en" as const,
  aiProcessing: true,
};
const everything = {
  name: "바람칼 4/5 아무나",
  game: "lol",
  map: null,
  capacity: 5,
  visibility: "public",
};

const created = () =>
  Response.json({
    room_id: "r_new",
    participant_id: "p_new",
    room_token: "<room_token>",
    livekit_token: "<livekit_token>",
    invite_url: "https://example.test/i/new-link",
  });

/** 명령이 실패해도 200이고 code로 구분한다. */
const replied = (reply: object) =>
  Response.json({
    command_id: "cmd_1",
    state: "failed",
    name: null,
    values: null,
    code: null,
    text: null,
    ...reply,
  });
const drafted = (values: object) =>
  replied({ state: "needs_confirm", name: "create_room", values });

const answer = vi.fn<() => Promise<Response>>();
const create = vi.fn<() => Promise<Response>>();
let sent: { path: string; body: Record<string, unknown> }[] = [];

beforeEach(() => {
  sent = [];
  answer.mockReset().mockResolvedValue(drafted(draftResponse));
  create
    .mockReset()
    .mockResolvedValue(
      Response.json({ code: "INVALID_REQUEST" }, { status: 422 }),
    );
  vi.spyOn(accountApi, "fetchMe").mockResolvedValue(member);
  vi.spyOn(accountApi, "patchMe").mockResolvedValue(member);
  vi.spyOn(roomApi, "currentRoomSession").mockResolvedValue({ state: "none" });
  vi.stubEnv("DEV", false);
  vi.stubGlobal("crypto", webcrypto);
  vi.stubGlobal("fetch", async (path: string, init: RequestInit) => {
    if (init.body) sent.push({ path, body: JSON.parse(String(init.body)) });
    // 홈 메뉴가 내 서버를 읽는다.
    if (path === "/api/v1/servers") return Response.json({ items: [] });
    if (path === "/api/v1/agent/messages") return answer();
    if (path === "/api/v1/rooms" && init.method === "GET")
      return Response.json({ items: [], next_before: null });
    if (path === "/api/v1/rooms" && init.method === "POST") return create();
    return new Response(null, { status: 204 });
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  useAccount.setState({ status: "checking" }, true);
  useSession.setState({ current: null });
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  sessionStorage.clear();
  history.replaceState(null, "", "/");
});

const button = (name: string) =>
  screen.getByRole<HTMLButtonElement>("button", { name });
const panel = () =>
  within(screen.getByRole("complementary", { name: "PingPong AI" }));
const field = (name: string) =>
  panel().getByLabelText<HTMLInputElement | HTMLSelectElement>(name);
const chosen = (name: string) =>
  screen.getByRole<HTMLInputElement>("radio", { name }).checked;
const drafts = () =>
  sent.filter(({ path }) => path === "/api/v1/agent/messages");
const creations = () => sent.filter(({ path }) => path === "/api/v1/rooms");

let view: ReturnType<typeof render>;
async function ask(text: string) {
  history.replaceState(null, "", "/screens/home");
  view = render(<App />);
  fireEvent.click(await screen.findByRole("button", { name: "AI" }));
  fireEvent.change(field("만들고 싶은 방"), { target: { value: text } });
  fireEvent.click(button("보내기"));
}

// 버튼이 막 나타난 순간에는 React가 요청 결과를 받을 준비를 끝내지 않았을 수 있다.
// 가짜 응답은 그 전에 끝나 실패 처리가 빠지므로, 한 번 다시 그려 준비를 끝내고 누른다.
async function press(name: string) {
  const target = await screen.findByRole("button", { name });
  view.rerender(<App />);
  fireEvent.click(target);
}

test("문장에 없던 값만 기본값으로 채워 묶고, 누르기 전에는 방을 만들지 않는다", async () => {
  await ask(draftRequest.text);
  await screen.findByText("이렇게 만들까요?");
  expect(drafts().map(({ body }) => body)).toEqual([
    {
      event_id: expect.any(String),
      command_id: null,
      text: draftRequest.text,
    },
  ]);
  expect(field("방 이름").value).toBe(draftResponse.name);
  expect(field("게임").value).toBe("lol");
  const unsaid = within(screen.getByRole("group", { name: "안 적은 항목" }));
  expect(unsaid.getByText("5명")).toBeTruthy();
  expect(unsaid.getByRole("radio", { name: "비공개 · 초대만" })).toBeTruthy();
  expect(unsaid.queryByLabelText("게임")).toBeNull();
  expect(chosen("비공개 · 초대만")).toBe(true);
  expect(creations()).toEqual([]);

  fireEvent.click(button("한 명 줄이기"));
  fireEvent.click(screen.getByRole("radio", { name: "공개" }));
  fireEvent.click(button("이대로 방 만들기"));
  await waitFor(() => expect(creations()).toHaveLength(1));
  expect(creations()[0].body).toMatchObject({
    name: draftResponse.name,
    game: "lol",
    capacity: 4,
    visibility: "public",
    nickname: member.nickname,
    speak_lang: "ko",
    listen_lang: "en",
    consents: { ai_processing: true, voice_sample: false, transcript: false },
  });
  // 실패하면 고친 값을 그대로 두고 이유를 알린다.
  await screen.findByText("방 이름과 닉네임 등 입력 내용을 확인해 주세요.");
  expect(screen.getByText("4명")).toBeTruthy();
});

test("방을 만들면 바로 그 방으로 들어간다", async () => {
  create.mockResolvedValue(created());
  await ask("바람칼 4/5 아무나");
  await press("이대로 방 만들기");
  await waitFor(() => expect(location.pathname).toBe("/rooms/current"));
  expect(useSession.getState().current).toMatchObject({
    roomId: "r_new",
    freshHost: true,
  });
  expect(
    screen.queryByRole("complementary", { name: "PingPong AI" }),
  ).toBeNull();
});

test("방이 만들어졌는지 모르면 같은 설정으로 다시 확인하게 한다", async () => {
  create
    .mockResolvedValueOnce(
      Response.json({ code: "INTERNAL_ERROR" }, { status: 500 }),
    )
    .mockResolvedValueOnce(created());
  answer.mockResolvedValue(drafted(everything));
  await ask(everything.name);
  await press("이대로 방 만들기");
  await screen.findByRole("dialog", { name: "임시방 만들기" });
  expect(
    screen.getByText(/^이전 방 생성 결과를 확인할 수 없어요/),
  ).toBeTruthy();
  fireEvent.click(button("만들기"));
  fireEvent.click(button("그래도 방 만들기"));
  await waitFor(() => expect(location.pathname).toBe("/rooms/current"));
  // 같은 요청 번호로 보내야 서버가 방을 두 개 만들지 않는다.
  const [first, second] = creations().map(({ body }) => body);
  expect(second).toEqual(first);
});

test("다른 기기에서 방에 있으면 이유를 알리고 다시 확인할 수 있다", async () => {
  create.mockResolvedValue(
    Response.json({ code: "IN_ROOM_ON_OTHER_DEVICE" }, { status: 409 }),
  );
  await ask("칼바람 할 사람");
  await press("이대로 방 만들기");
  await screen.findByText(/^다른 기기에서 이 계정으로 방에 참여 중이에요/);
  await press("참여 상태 다시 확인");
  await waitFor(() => expect(panel().queryByRole("alert")).toBeNull());
  expect(creations()).toHaveLength(1);
});

test("늦게 끝난 참여 확인이 새로 보낸 방 만들기를 지우지 않는다", async () => {
  create.mockResolvedValueOnce(
    Response.json({ code: "IN_ROOM_ON_OTHER_DEVICE" }, { status: 409 }),
  );
  await ask("칼바람 할 사람");
  await press("이대로 방 만들기");
  await screen.findByText(/^다른 기기에서 이 계정으로 방에 참여 중이에요/);
  let left!: (state: { state: "none" }) => void;
  vi.mocked(roomApi.currentRoomSession).mockReturnValueOnce(
    new Promise((done) => {
      left = done;
    }),
  );
  let finish!: (response: Response) => void;
  create.mockReturnValueOnce(
    new Promise((done) => {
      finish = done;
    }),
  );
  await press("참여 상태 다시 확인");
  fireEvent.click(button("이대로 방 만들기"));
  await waitFor(() => expect(creations()).toHaveLength(2));
  await act(async () => {
    left({ state: "none" });
    await new Promise((done) => setTimeout(done, 50));
  });
  finish(Response.json({ code: "INVALID_REQUEST" }, { status: 422 }));
  await panel().findByRole("alert");
  fireEvent.click(button("이대로 방 만들기"));
  await waitFor(() => expect(creations()).toHaveLength(3));
});

test("휴대폰에서는 AI 창에 가려진 홈으로 초점이 가지 않는다", async () => {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query === "(max-width: 760px)",
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  history.replaceState(null, "", "/screens/home");
  render(<App />);
  const toggle = await screen.findByRole("button", { name: "AI" });
  const home = toggle.closest("[data-screen]");
  expect(home?.hasAttribute("inert")).toBe(false);
  fireEvent.click(toggle);
  expect(home?.hasAttribute("inert")).toBe(true);
  fireEvent.click(button("PingPong AI 닫기"));
  expect(home?.hasAttribute("inert")).toBe(false);
  expect(document.activeElement).toBe(toggle);
});

test("모두 적은 문장에는 기본값 상자를 보이지 않는다", async () => {
  answer.mockResolvedValue(drafted(everything));
  await ask(everything.name);
  await screen.findByText("이렇게 만들까요?");
  expect(screen.queryByText("안 적은 항목")).toBeNull();
  expect(screen.getByText("5명")).toBeTruthy();
  expect(chosen("공개")).toBe(true);
});

test("게임을 찾지 못하면 고를 때까지 만들 수 없고 인원은 고른 게임을 따른다", async () => {
  answer.mockResolvedValue(
    drafted({ ...draftResponse, name: "가볍게 한 판", game: null }),
  );
  await ask("가볍게 한 판");
  await screen.findByText("게임을 골라 주세요.");
  expect(button("이대로 방 만들기").disabled).toBe(true);
  expect(screen.getByText("4명")).toBeTruthy();
  fireEvent.change(field("게임"), { target: { value: "valorant" } });
  expect(screen.getByText("이렇게 만들까요?")).toBeTruthy();
  expect(screen.getByText("5명")).toBeTruthy();
  expect(button("이대로 방 만들기").disabled).toBe(false);
});

test("맵은 찾았을 때만 보이고 게임을 바꾸면 보내지 않는다", async () => {
  answer.mockResolvedValue(
    drafted({ ...everything, game: "pubg", map: "erangel", capacity: 4 }),
  );
  await ask("에란겔 스쿼드");
  await screen.findByText("이렇게 만들까요?");
  expect(field("맵").value).toBe("erangel");
  await press("이대로 방 만들기");
  await waitFor(() => expect(creations()).toHaveLength(1));
  expect(creations()[0].body.map).toBe("erangel");
  await screen.findByRole("alert");
  fireEvent.change(field("게임"), { target: { value: "lol" } });
  expect(panel().queryByLabelText("맵")).toBeNull();
  fireEvent.click(button("이대로 방 만들기"));
  await waitFor(() => expect(creations()).toHaveLength(2));
  expect(creations()[1].body).not.toHaveProperty("map");
});

test("초안에 실패하면 같은 문장으로 다시 시도하거나 직접 만들 수 있다", async () => {
  answer.mockResolvedValueOnce(replied({ code: "AI_FAILED" }));
  await ask("칼바람 할 사람");
  await screen.findByText("초안을 만들지 못했어요.");
  fireEvent.click(button("다시 시도"));
  await screen.findByText("이렇게 만들까요?");
  expect(drafts().map(({ body }) => body.text)).toEqual([
    "칼바람 할 사람",
    "칼바람 할 사람",
  ]);
  cleanup();
  answer.mockResolvedValueOnce(replied({ code: "AI_FAILED" }));
  await ask("칼바람 할 사람");
  fireEvent.click(await screen.findByRole("button", { name: "직접 만들기" }));
  await screen.findByRole("dialog", { name: "임시방 만들기" });
  expect(screen.getByText("방 설정", { selector: ".room-step" })).toBeTruthy();
});

test("초안을 받은 뒤 다른 기기에서 동의를 껐으면 초안을 채운 채 동의부터 받는다", async () => {
  answer.mockResolvedValue(drafted(everything));
  await ask(everything.name);
  await screen.findByText("이렇게 만들까요?");
  vi.mocked(accountApi.fetchMe).mockResolvedValue({
    ...member,
    aiProcessing: false,
  });
  await press("이대로 방 만들기");
  await screen.findByRole("dialog", { name: "임시방 만들기" });
  expect(creations()).toEqual([]);
  fireEvent.click(screen.getByLabelText(/필수.*실시간 AI 통역/));
  fireEvent.click(button("만들기"));
  await waitFor(() => expect(creations()).toHaveLength(1));
  expect(creations()[0].body).toMatchObject({
    name: everything.name,
    game: "lol",
    capacity: 5,
    visibility: "public",
  });
});

test("초안을 보는 중에 동의가 꺼진 것을 알았으면 동의를 켜지 않고 방 만들기 창으로 보낸다", async () => {
  await ask("칼바람 할 사람");
  await screen.findByText("이렇게 만들까요?");
  act(() => setMember({ ...member, aiProcessing: false }));
  await press("이대로 방 만들기");
  await screen.findByRole("dialog", { name: "임시방 만들기" });
  expect(accountApi.patchMe).not.toHaveBeenCalled();
  expect(creations()).toEqual([]);
});

test("AI 버튼은 회원 화면마다 있고, 닫으면 버튼으로 초점이 돌아온다", async () => {
  history.replaceState(null, "", "/screens/home");
  render(<App />);
  const toggle = await screen.findByRole("button", { name: "AI" });
  fireEvent.click(toggle);
  expect(toggle.getAttribute("aria-expanded")).toBe("true");
  expect(document.activeElement).toBe(field("만들고 싶은 방"));
  fireEvent.click(button("바람칼 4/5 아무나"));
  expect(field("만들고 싶은 방").value).toBe("바람칼 4/5 아무나");
  expect(drafts()).toEqual([]);
  fireEvent.keyDown(field("만들고 싶은 방"), { key: "Escape" });
  expect(
    screen.queryByRole("complementary", { name: "PingPong AI" }),
  ).toBeNull();
  expect(document.activeElement).toBe(toggle);
  cleanup();

  history.replaceState(null, "", "/screens/explore");
  render(<App />);
  await screen.findByRole("heading", { name: "게임별 서버 찾기" });
  expect(screen.getByRole("button", { name: "AI" })).toBeTruthy();
});

test("게스트에게는 AI 버튼을 보이지 않는다", async () => {
  vi.mocked(accountApi.fetchMe).mockRejectedValue(
    new ApiError("LOGIN_REQUIRED", 401),
  );
  history.replaceState(null, "", "/screens/explore");
  render(<App />);
  await screen.findByRole("heading", { name: "게임별 서버 찾기" });
  expect(screen.queryByRole("button", { name: "AI" })).toBeNull();
  cleanup();
  history.replaceState(null, "", "/screens/home");
  render(<App />);
  await screen.findByRole("heading", { name: "로그인" });
  expect(screen.queryByRole("button", { name: "AI" })).toBeNull();
});

test("만드는 중에는 새 문장을 보낼 수 없고, 다른 화면으로 가면 실패해도 다시 데려오지 않는다", async () => {
  let finish!: (response: Response) => void;
  create.mockReturnValue(
    new Promise((done) => {
      finish = done;
    }),
  );
  await ask("칼바람 할 사람");
  await press("이대로 방 만들기");
  await waitFor(() => expect(creations()).toHaveLength(1));
  fireEvent.change(field("만들고 싶은 방"), { target: { value: "다른 방" } });
  expect(button("보내기").disabled).toBe(true);
  fireEvent.click(screen.getAllByRole("link", { name: "친구" })[0]);
  await waitFor(() => expect(location.pathname).toBe("/screens/friends"));
  await act(async () => {
    finish(Response.json({ code: "INTERNAL_ERROR" }, { status: 500 }));
    await new Promise((done) => setTimeout(done, 50));
  });
  expect(location.pathname).toBe("/screens/friends");
  expect(drafts()).toHaveLength(1);
});

const consentDialog = () =>
  screen.findByRole("dialog", { name: "AI 처리 동의 필요" });

test("동의를 끈 회원의 문장은 동의한 뒤에만 보내고, 취소하면 적은 글을 남긴다", async () => {
  vi.mocked(accountApi.fetchMe).mockResolvedValue({
    ...member,
    aiProcessing: false,
  });
  await ask("칼바람 할 사람");
  const dialog = within(await consentDialog());
  expect(
    dialog.getByText(
      "적은 글, 방 이름, 게임 정보, 통역 확인을 요청한 말, 음성 명령과 방 참여자의 닉네임과 별명",
    ),
  ).toBeTruthy();
  expect(dialog.getByText("음성 사용 및 AI 통역 처리")).toBeTruthy();
  fireEvent.click(dialog.getByRole("button", { name: "취소" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(field("만들고 싶은 방").value).toBe("칼바람 할 사람");
  expect(accountApi.patchMe).not.toHaveBeenCalled();
  expect(drafts()).toEqual([]);

  fireEvent.click(button("보내기"));
  await consentDialog();
  await press("동의하고 계속하기");
  await screen.findByText("이렇게 만들까요?");
  expect(accountApi.patchMe).toHaveBeenCalledExactlyOnceWith({
    aiProcessing: true,
  });
  expect(drafts().map(({ body }) => body.text)).toEqual(["칼바람 할 사람"]);
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(field("만들고 싶은 방").value).toBe("");
});

test("동의를 저장하지 못하면 이유를 알리고 문장을 보내지 않는다", async () => {
  vi.mocked(accountApi.fetchMe).mockResolvedValue({
    ...member,
    aiProcessing: null,
  });
  vi.mocked(accountApi.patchMe).mockRejectedValueOnce(
    new ApiError("INTERNAL_ERROR", 500),
  );
  await ask("칼바람 할 사람");
  await consentDialog();
  await press("동의하고 계속하기");
  await screen.findByText(/^저장하지 못했어요/);
  expect(drafts()).toEqual([]);
  await press("동의하고 계속하기");
  await screen.findByText("이렇게 만들까요?");
  expect(drafts()).toHaveLength(1);
});

test("저장하는 동안 취소하면 동의가 저장돼도 문장을 보내지 않는다", async () => {
  vi.mocked(accountApi.fetchMe).mockResolvedValue({
    ...member,
    aiProcessing: false,
  });
  let saved!: (value: typeof member) => void;
  vi.mocked(accountApi.patchMe).mockReturnValueOnce(
    new Promise((done) => {
      saved = done;
    }),
  );
  await ask("칼바람 할 사람");
  await consentDialog();
  await press("동의하고 계속하기");
  await screen.findByRole("button", { name: "저장 중" });
  expect(accountApi.patchMe).toHaveBeenCalledExactlyOnceWith({
    aiProcessing: true,
  });
  fireEvent.click(button("취소"));
  await act(async () => {
    saved(member);
    await new Promise((done) => setTimeout(done, 50));
  });
  expect(currentMember()?.aiProcessing).toBe(true);
  expect(drafts()).toEqual([]);
  expect(field("만들고 싶은 방").value).toBe("칼바람 할 사람");
});

test("다른 기기에서 동의를 껐으면 서버가 거절한 뒤 같은 창으로 다시 묻는다", async () => {
  answer.mockResolvedValueOnce(
    replied({ state: "rejected", code: "CONSENT_REQUIRED" }),
  );
  await ask("칼바람 할 사람");
  fireEvent.change(field("만들고 싶은 방"), { target: { value: "다른 방" } });
  await consentDialog();
  fireEvent.click(button("취소"));
  // 보낸 문장과 새로 적던 글이 모두 남고, 다시 시도해도 동의부터 묻는다.
  expect(panel().getByText("칼바람 할 사람")).toBeTruthy();
  expect(field("만들고 싶은 방").value).toBe("다른 방");
  await press("다시 시도");
  await consentDialog();
  expect(drafts()).toHaveLength(1);
  await press("동의하고 계속하기");
  await screen.findByText("이렇게 만들까요?");
  expect(drafts().map(({ body }) => body.text)).toEqual([
    "칼바람 할 사람",
    "칼바람 할 사람",
  ]);
});

test("다시 시도해도 새로 적던 글은 지우지 않는다", async () => {
  answer.mockResolvedValueOnce(replied({ code: "AI_FAILED" }));
  await ask("칼바람 할 사람");
  await screen.findByText("초안을 만들지 못했어요.");
  fireEvent.change(field("만들고 싶은 방"), { target: { value: "다른 방" } });
  await press("다시 시도");
  await screen.findByText("이렇게 만들까요?");
  expect(field("만들고 싶은 방").value).toBe("다른 방");
});

test("하루 횟수를 다 썼으면 다시 시도 없이 직접 만들게 한다", async () => {
  answer.mockResolvedValue(
    replied({
      state: "rejected",
      code: "AI_LIMIT_REACHED",
      text: "오늘 쓸 수 있는 AI 횟수를 다 썼어요.",
    }),
  );
  await ask("칼바람 할 사람");
  await screen.findByText(
    "오늘 쓸 수 있는 AI 횟수를 다 썼어요. 내일 다시 쓸 수 있어요.",
  );
  expect(screen.queryByRole("button", { name: "다시 시도" })).toBeNull();
  await press("직접 만들기");
  await screen.findByRole("dialog", { name: "임시방 만들기" });
});
