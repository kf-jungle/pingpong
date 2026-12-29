import { webcrypto } from "node:crypto";
import current from "../../contracts/room/current.response.json";
import createRequest from "../../contracts/room/create.request.json";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { App } from "./App";
import { useInvitation } from "./features/onboarding/invitation";
import * as roomApi from "./features/room/roomApi";

beforeEach(() => {
  vi.spyOn(roomApi, "currentRoomSession").mockResolvedValue({ state: "none" });
  vi.stubEnv("DEV", false);
  vi.stubGlobal(
    "fetch",
    vi.fn(async () =>
      Response.json({
        name: "연습 파티",
        game: "pubg",
        map: null,
        langs: ["ko"],
        participants: 1,
        capacity: 2,
      }),
    ),
  );
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  useInvitation.setState({ pending: null, failure: null });
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  history.replaceState(null, "", "/");
});

function open(path: string) {
  history.replaceState(null, "", path);
  render(<App />);
}

test.each([
  "/",
  "/screens/party-call",
  "/rooms/preview",
  "/dev/screens",
  "/screens/home",
  "/screens/code",
  "/screens/code-ok",
  "/unknown",
])("배포 주소 %s 에서 실제 방 입구를 표시한다", async (path) => {
  open(path);
  await screen.findByRole("link", { name: "게스트로 방 만들기" });
  expect(screen.getByLabelText("초대 코드 또는 링크")).toBeDefined();
  expect(document.body.textContent).not.toMatch(
    /도윤|Alex|음성 연결됨|시연|랭크 스쿼드/,
  );
  expect(fetch).not.toHaveBeenCalled();
});

test("방을 만들 때 서버 모집이나 예시 채널 없이 바로 방 이름을 입력한다", async () => {
  open("/");
  fireEvent.click(
    await screen.findByRole("link", { name: "게스트로 방 만들기" }),
  );
  await screen.findByLabelText("방 이름");
  expect(screen.getByRole("dialog", { name: "임시방 만들기" })).toBeTruthy();
  expect(screen.getByRole("heading", { name: "로그인" })).toBeTruthy();
  expect(screen.queryByLabelText("공개 범위")).toBeNull();
  expect(screen.queryByLabelText("임시방으로 만들기")).toBeNull();
  expect(screen.queryByLabelText("서버 선택")).toBeNull();
  fireEvent.click(screen.getByText("취소"));
  await screen.findByRole("link", { name: "게스트로 방 만들기" });
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(location.pathname).toBe("/screens/login");
  expect(fetch).not.toHaveBeenCalled();
});

test("게스트가 이전 단계로 돌아와도 입력을 유지하고 마지막에만 초대 전용 방을 요청한다", async () => {
  vi.stubGlobal("crypto", webcrypto);
  vi.mocked(fetch)
    .mockResolvedValueOnce(new Response(null, { status: 204 }))
    .mockResolvedValueOnce(
      Response.json({ code: "INVALID_REQUEST" }, { status: 422 }),
    );
  open("/rooms/new");
  const room = await screen.findByLabelText<HTMLInputElement>("방 이름");
  const click = (name: string) =>
    fireEvent.click(screen.getByRole("button", { name }));
  fireEvent.change(room, { target: { value: createRequest.name } });
  fireEvent.change(screen.getByLabelText("최대 인원"), {
    target: { value: String(createRequest.capacity) },
  });
  click("다음");
  const nickname =
    screen.getByLabelText<HTMLInputElement>("이 방에서 쓸 닉네임");
  fireEvent.change(nickname, { target: { value: createRequest.nickname } });
  const terms =
    screen.getByLabelText<HTMLInputElement>(/필수.*게스트 이용약관/);
  fireEvent.click(terms);
  click("설정 확인");
  expect(screen.queryByRole("button", { name: "방 만들기" })).toBeNull();
  fireEvent.click(screen.getByLabelText(/필수.*실시간 AI 통역/));
  click("설정 확인");
  expect(screen.getByText(/최대 2명/)).toBeTruthy();
  expect(screen.getByText("기본 목소리")).toBeTruthy();
  expect(screen.getByText("미동의")).toBeTruthy();
  click("이전");
  expect(nickname.value).toBe(createRequest.nickname);
  expect(terms.checked).toBe(true);
  click("이전");
  expect(room.value).toBe(createRequest.name);
  click("다음");
  click("설정 확인");
  expect(fetch).not.toHaveBeenCalled();
  const submit = screen.getByRole("button", { name: "방 만들기" });
  fireEvent.click(submit);
  fireEvent.click(submit);
  await screen.findByText(/방 이름과 닉네임 등 입력 내용을 확인/);
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(fetch).toHaveBeenNthCalledWith(
    1,
    "/api/v1/guest-sessions",
    expect.objectContaining({ method: "POST" }),
  );
  const [url, init] = vi.mocked(fetch).mock.calls[1];
  expect(url).toBe("/api/v1/rooms");
  expect(init?.method).toBe("POST");
  expect(JSON.parse(String(init?.body))).toEqual({
    ...createRequest,
    request_id: expect.any(String),
  });
  click("이전");
  expect(screen.getByLabelText<HTMLInputElement>(/닉네임/).value).toBe(
    createRequest.nickname,
  );
});

test("기본 목소리로 입장하며 전체 동의 후 기록 저장을 취소해도 필수 동의는 유지한다", async () => {
  open("/i/test-link");
  await screen.findByLabelText("닉네임");
  const checkbox = (name: RegExp) =>
    screen.getByRole<HTMLInputElement>("checkbox", { name });
  const all = checkbox(/전체 동의/);
  const record = checkbox(/대화 기록 저장/);
  expect(screen.getByText(/기본 목소리로 바로 입장/)).toBeDefined();
  expect(screen.queryByRole("radio")).toBeNull();
  expect(screen.queryByLabelText(/음성 샘플 사용/)).toBeNull();
  expect(record.required).toBe(false);
  fireEvent.click(all);
  expect(record.checked).toBe(true);
  fireEvent.click(record);
  expect(all.indeterminate).toBe(true);
  expect(checkbox(/게스트 이용약관/).checked).toBe(true);
  expect(checkbox(/실시간 AI 통역/).checked).toBe(true);
  fireEvent.click(all);
  expect(screen.getAllByRole("checkbox", { checked: true })).toHaveLength(4);
  fireEvent.click(all);
  expect(screen.queryAllByRole("checkbox", { checked: true })).toHaveLength(0);
});

test("내 언어는 말하기와 듣기에 적용하고 별도 설정을 접으면 다시 일치시킨다", async () => {
  open("/i/test-link");
  const speak = await screen.findByLabelText<HTMLSelectElement>("내 언어");
  const toggle = screen.getByRole("button", { name: "듣기 언어 따로 설정" });
  const languages = () => {
    const data = new FormData(speak.form!);
    return [data.get("speak_lang"), data.getAll("listen_lang")];
  };
  expect(screen.queryByLabelText("듣기 언어")).toBeNull();
  fireEvent.change(speak, { target: { value: "ja" } });
  expect(languages()).toEqual(["ja", ["ja"]]);
  fireEvent.click(toggle);
  expect(languages()).toEqual(["ja", ["ja"]]);
  fireEvent.change(screen.getByLabelText("듣기 언어"), {
    target: { value: "en" },
  });
  expect(languages()).toEqual(["ja", ["en"]]);
  fireEvent.click(toggle);
  expect(screen.queryByLabelText("듣기 언어")).toBeNull();
  expect(languages()).toEqual(["ja", ["ja"]]);
});

test.each([
  "7K2-M9Q",
  "abc012345",
  "demo-party-invite",
  "https://other.example/i/example",
  "https://other.example/i/012345",
  "가나다",
  "12345",
  "0123456",
])(
  "유효하지 않은 코드와 다른 사이트의 초대는 조회하지 않는다 (%s)",
  async (input) => {
    open("/");
    fireEvent.change(await screen.findByLabelText("초대 코드 또는 링크"), {
      target: { value: input },
    });
    fireEvent.blur(screen.getByLabelText("초대 코드 또는 링크"));
    expect(screen.getByRole("alert")).toBeDefined();
    expect(fetch).not.toHaveBeenCalled();
  },
);

test("초대 코드는 입력 중에도 숫자 여섯 자리까지만 남기고 앞자리 0을 유지한다", async () => {
  open("/");
  const input =
    await screen.findByLabelText<HTMLInputElement>("초대 코드 또는 링크");
  expect(input.inputMode).toBe("numeric");
  for (const [value, expected] of [
    ["한글abc", ""],
    ["0한1글2", "012"],
    ["0123456", "012"],
  ]) {
    fireEvent.change(input, { target: { value } });
    expect(input.value).toBe(expected);
  }
  expect(fetch).not.toHaveBeenCalled();
  fireEvent.change(input, { target: { value: "012-3 45" } });
  expect(input.value).toBe("012345");
  await screen.findByLabelText("닉네임");
  expect(fetch).toHaveBeenCalledWith(
    "/api/v1/invites/012345",
    expect.anything(),
  );
});

test("입력기 조합이 끝난 후에만 한 번 초대를 조회한다", async () => {
  open("/");
  const input = await screen.findByLabelText("초대 코드 또는 링크");
  fireEvent.compositionStart(input);
  fireEvent.change(input, { target: { value: "012345" } });
  fireEvent.keyDown(input, { key: "Enter", isComposing: true });
  expect(fetch).not.toHaveBeenCalled();
  expect(screen.queryByRole("alert")).toBeNull();
  fireEvent.compositionEnd(input);
  await screen.findByLabelText("닉네임");
  expect(fetch).toHaveBeenCalledTimes(1);
});

test.each([
  ["012-345", "012345"],
  [location.origin + "/i/test-link", "test-link"],
  [location.origin + "/i/link-123_abc?from=chat#join", "link-123_abc"],
])("초대 자동 조회 후 동의 화면을 연다 (%s)", async (input, code) => {
  open("/");
  fireEvent.change(await screen.findByLabelText("초대 코드 또는 링크"), {
    target: { value: input },
  });
  await screen.findByLabelText("닉네임");
  expect(location.pathname).toBe("/rooms/join");
  expect(JSON.stringify(history.state)).not.toContain(code);
  expect(fetch).toHaveBeenCalledWith(
    "/api/v1/invites/" + code,
    expect.anything(),
  );
  expect(screen.getByLabelText(/필수.*게스트 이용약관/)).toBeDefined();
});

test("없는 초대를 로그인 입력란에서 정정하고 바로 붙여 넣어도 조회는 한 번씩만 한다", async () => {
  vi.mocked(fetch).mockResolvedValueOnce(
    Response.json({ code: "INVITE_NOT_FOUND" }, { status: 404 }),
  );
  open("/screens/code");
  await screen.findByRole("heading", { name: "로그인" });
  expect(screen.queryByText("초대 코드로 입장")).toBeNull();
  const field = screen.getByLabelText<HTMLInputElement>("초대 코드 또는 링크");
  field.focus();
  const paste = (value: string) =>
    fireEvent.paste(field, { clipboardData: { getData: () => value } });
  paste("000-000");
  expect((await screen.findByRole("alert")).textContent).toMatch(/잘못된/);
  expect(location.pathname).toBe("/screens/code");
  expect(field.getAttribute("aria-invalid")).toBe("true");
  expect(field.closest(".invite-pin")?.getAttribute("data-error")).toBe("true");
  expect(document.activeElement).toBe(field);
  expect([field.selectionStart, field.selectionEnd]).toEqual([0, 6]);
  paste(location.origin + "/012345");
  await screen.findByLabelText("닉네임");
  expect(screen.getByLabelText(/필수.*게스트 이용약관/)).toBeDefined();
  expect(screen.queryByRole("alert")).toBeNull();
  expect(vi.mocked(fetch).mock.calls.map(([url]) => url)).toEqual([
    "/api/v1/invites/000000",
    "/api/v1/invites/012345",
  ]);
});

test("초대 조회 중 숫자를 고치면 이전 요청을 취소하고 늦은 성공으로 이동하지 않는다", async () => {
  let finish!: (response: Response) => void;
  vi.mocked(fetch).mockReturnValueOnce(
    new Promise<Response>((resolve) => {
      finish = resolve;
    }),
  );
  open("/");
  const field = await screen.findByLabelText("초대 코드 또는 링크");
  fireEvent.change(field, { target: { value: "012345" } });
  const signal = vi.mocked(fetch).mock.calls[0][1]?.signal;
  fireEvent.change(field, { target: { value: "01234" } });
  expect(signal?.aborted).toBe(true);
  await act(async () => {
    finish(
      Response.json({
        name: "이전 방",
        game: "pubg",
        map: null,
        langs: ["ko"],
        participants: 1,
        capacity: 2,
      }),
    );
  });
  expect(location.pathname).toBe("/");
  expect(useInvitation.getState().pending).toBeNull();
  expect(screen.queryByRole("alert")).toBeNull();
});

test("직접 연 만료 링크는 로그인 화면에서 다른 코드를 입력할 수 있다", async () => {
  vi.mocked(fetch).mockResolvedValueOnce(
    Response.json({ code: "INVITE_EXPIRED" }, { status: 410 }),
  );
  open("/i/expired-link");
  await screen.findByRole("heading", { name: "로그인" });
  expect(screen.getByRole("alert").textContent).toContain("만료");
  expect(JSON.stringify(history.state)).not.toContain("expired-link");
  const field = screen.getByLabelText("초대 코드 또는 링크");
  expect(field.getAttribute("aria-invalid")).toBe("true");
  fireEvent.change(field, { target: { value: "012345" } });
  await screen.findByLabelText("닉네임");
  expect(fetch).toHaveBeenCalledTimes(2);
});

test("직접 연 초대 링크는 서버에서 확인한 방의 프로필로 연결한다", async () => {
  open("/i/direct-invite");
  await screen.findByLabelText("닉네임");
  expect(screen.getByRole("heading", { name: "연습 파티" })).toBeDefined();
  expect(fetch).toHaveBeenCalledWith(
    "/api/v1/invites/direct-invite",
    expect.anything(),
  );
});

test("배포본에서도 목소리를 관리하고 기본 목소리로 로그인 화면에 돌아올 수 있다", async () => {
  open("/screens/set-myvoice");
  const back = await screen.findByRole("button", {
    name: "기본 목소리로 계속",
  });
  expect(screen.queryByLabelText("4단계 중 4단계")).toBeNull();
  fireEvent.click(back);
  await screen.findByLabelText("초대 코드 또는 링크");
});

test("삭제 결과를 확인할 수 없을 때 녹음 화면 안에 안내를 표시한다", async () => {
  const message =
    "이 세션에서 샘플을 찾을 수 없어 삭제 여부를 확인하지 못했어요.";
  history.replaceState({ usr: { message } }, "", "/screens/voice-enroll");
  render(<App />);
  const notice = await screen.findByText(message);
  expect(notice.closest(".voice-enrollment")).not.toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "기본 목소리로 계속" }));
  await screen.findByLabelText("초대 코드 또는 링크");
  expect(screen.queryByText(message)).toBeNull();
});

test("이전 초대 화면에서 다른 방의 코드를 조회하거나 입장하지 않는다", async () => {
  useInvitation.setState({ pending: { code: "654321", originKey: "second" } });
  history.replaceState(
    { usr: { inviteFrom: "first" }, key: "older", idx: 1 },
    "",
    "/rooms/join",
  );
  render(<App />);
  await screen.findByText(/입장 정보가 없어요/);
  expect(screen.queryByLabelText("닉네임")).toBeNull();
  expect(fetch).not.toHaveBeenCalled();
});

test("방에서 새로고침하면 참여 상태를 먼저 확인하고 방이 없을 때만 초대 입력으로 돌아간다", async () => {
  vi.mocked(roomApi.currentRoomSession).mockRestore();
  vi.mocked(fetch).mockImplementation(async () =>
    Response.json({ state: "none" }),
  );
  open("/rooms/current");
  await screen.findByText("현재 참여 중인 방이 없어요.");
  expect(screen.queryByText(/초대 코드를 다시 입력해 주세요/)).toBeNull();
  expect(fetch).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("link", { name: "초대 코드 입력" }));
  await screen.findByLabelText("초대 코드 또는 링크");
  expect(fetch).toHaveBeenCalledTimes(2);
  for (const n of [1, 2])
    expect(fetch).toHaveBeenNthCalledWith(
      n,
      "/api/v1/room-sessions/current",
      expect.objectContaining({ method: "GET" }),
    );
  expect(screen.queryByText("기존 방으로 돌아가기")).toBeNull();
});

test.each(["/", "/i/test-link"])(
  "로그인과 초대에서 기존 참여를 조회하고 복귀를 눌러야 다시 확인한다 (%s)",
  async (path) => {
    vi.mocked(roomApi.currentRoomSession).mockRestore();
    const preview = vi.mocked(fetch).getMockImplementation()!;
    vi.mocked(fetch).mockImplementation(async (url, init) =>
      url === "/api/v1/room-sessions/current"
        ? Response.json(current)
        : preview(url, init),
    );
    open(path);
    const resume = await screen.findByRole("button", {
      name: "기존 방으로 돌아가기",
    });
    const calls = () =>
      vi
        .mocked(fetch)
        .mock.calls.filter(([url]) => String(url).includes("/room-sessions/"));
    const get = [
      "/api/v1/room-sessions/current",
      expect.objectContaining({ method: "GET" }),
    ];
    expect(calls()).toEqual([get]);
    expect(screen.queryByText("여기서 이어가기")).toBeNull();
    fireEvent.click(resume);
    await screen.findByRole("button", { name: "여기서 이어가기" });
    expect(calls()).toEqual([get, get]);
    expect(location.pathname).not.toBe("/rooms/current");
  },
);

test("오프라인에서 초대 조회를 중단하고 직접 다시 확인할 수 있다", async () => {
  const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
  try {
    open("/i/offline-link");
    await screen.findByText(/오프라인 상태/);
    expect(fetch).not.toHaveBeenCalled();
    online.mockReturnValue(true);
    fireEvent.click(screen.getByRole("button", { name: "다시 확인" }));
    await screen.findByLabelText("닉네임");
    expect(fetch).toHaveBeenCalledTimes(1);
  } finally {
    online.mockRestore();
  }
});

test("게스트가 회원 홈을 직접 열어도 예시 계정과 인증 요청 없이 로그인으로 이동한다", async () => {
  open("/screens/home");
  await screen.findByRole("heading", { name: "로그인" });
  const email = screen.getByLabelText<HTMLInputElement>("이메일");
  expect(email.value).toBe("");
  expect(email.disabled).toBe(true);
  for (const name of ["Google로 계속하기", "인증번호 받기"]) {
    const button = screen.getByRole<HTMLButtonElement>("button", { name });
    expect(button.disabled).toBe(true);
    fireEvent.click(button);
  }
  expect(screen.queryByRole("link", { name: "홈 둘러보기" })).toBeNull();
  expect(screen.queryByRole("heading", { name: "파티 찾기" })).toBeNull();
  expect(screen.queryByRole("button", { name: "초대 확인" })).toBeNull();
  expect(screen.queryByText("기존 방으로 돌아가기")).toBeNull();
  expect(location.pathname).toBe("/screens/login");
  expect(document.body.textContent).not.toMatch(
    /도윤|Alex|게임 중|모집 중인 파티|음성 연결됨/,
  );
  expect(fetch).not.toHaveBeenCalled();
});
test("게임 분류를 고르면 실제 방 설정에 선택한 게임을 넘긴다", async () => {
  open("/screens/explore");
  fireEvent.click(await screen.findByRole("button", { name: "발로란트" }));
  expect(
    screen.queryByRole("link", { name: "배틀그라운드 방 만들기" }),
  ).toBeNull();
  fireEvent.click(screen.getByRole("link", { name: "발로란트 방 만들기" }));
  expect(
    (await screen.findByRole<HTMLSelectElement>("combobox", { name: "게임" }))
      .value,
  ).toBe("valorant");
  expect(fetch).not.toHaveBeenCalled();
});
test.each([
  ["friends", "친구"],
  ["dm", "개인 메시지"],
  ["server-create", "새 서버 만들기"],
  ["set-account", "계정과 로그인"],
  ["set-voice", "마이크와 스피커"],
  ["channel-text", "텍스트 채널"],
  ["login-code", "이메일 인증번호"],
])(
  "배포 화면 %s 에서 목업 데이터와 가짜 성공 상태를 제외한다",
  async (path, title) => {
    open("/screens/" + path);
    await screen.findByRole("heading", { name: title });
    expect(document.body.textContent).not.toMatch(
      /도윤|Alex|시연용|482913|doyun@|음성 연결됨|주말 스쿼드/,
    );
    expect(fetch).not.toHaveBeenCalled();
  },
);
