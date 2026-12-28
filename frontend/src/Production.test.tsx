import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { App } from "./App";
import { useInvitation } from "./features/onboarding/invitation";

beforeEach(() => {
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
  expect(screen.queryByLabelText("임시방으로 만들기")).toBeNull();
  expect(screen.queryByLabelText("서버 선택")).toBeNull();
  fireEvent.click(screen.getByText("취소"));
  await screen.findByRole("link", { name: "게스트로 방 만들기" });
  expect(screen.queryByRole("dialog")).toBeNull();
});

test.each([
  "7K2-M9Q",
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
    fireEvent.click(screen.getByRole("button", { name: "초대 확인" }));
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
    ["012-3 45", "012345"],
    ["0123456", "012345"],
  ]) {
    fireEvent.change(input, { target: { value } });
    expect(input.value).toBe(expected);
  }
  expect(fetch).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "초대 확인" }));
  await screen.findByLabelText("닉네임");
  expect(fetch).toHaveBeenCalledWith(
    "/api/v1/invites/012345",
    expect.anything(),
  );
});

test.each([
  ["012-345", "012345"],
  [location.origin + "/i/test-link", "test-link"],
  [location.origin + "/i/link-123_abc?from=chat#join", "link-123_abc"],
])("배포 홈에서 초대를 확인하고 동의 화면을 연다 (%s)", async (input, code) => {
  open("/");
  fireEvent.change(await screen.findByLabelText("초대 코드 또는 링크"), {
    target: { value: input },
  });
  fireEvent.click(screen.getByRole("button", { name: "초대 확인" }));
  await screen.findByLabelText("닉네임");
  expect(location.pathname).toBe("/rooms/join");
  expect(JSON.stringify(history.state)).not.toContain(code);
  expect(fetch).toHaveBeenCalledWith(
    "/api/v1/invites/" + code,
    expect.anything(),
  );
  expect(screen.getByLabelText(/필수.*게스트 이용약관/)).toBeDefined();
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

test("배포본에서도 목소리를 관리하고 기본 목소리로 홈에 돌아올 수 있다", async () => {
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
  vi.mocked(fetch).mockResolvedValueOnce(Response.json({ state: "none" }));
  open("/rooms/current");
  await screen.findByText("현재 참여 중인 방이 없어요.");
  expect(screen.queryByText(/초대 코드를 다시 입력해 주세요/)).toBeNull();
  fireEvent.click(screen.getByRole("link", { name: "초대 코드 입력" }));
  await screen.findByLabelText("초대 코드 또는 링크");
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(fetch).toHaveBeenCalledWith(
    "/api/v1/room-sessions/current",
    expect.objectContaining({ method: "GET" }),
  );
});

test("배포 홈에서는 기존 방 복귀를 직접 요청할 때만 참여 상태를 확인한다", async () => {
  vi.mocked(fetch).mockResolvedValueOnce(Response.json({ state: "none" }));
  open("/");
  const resume = await screen.findByRole("button", {
    name: "기존 방으로 돌아가기",
  });
  expect(fetch).not.toHaveBeenCalled();
  fireEvent.click(resume);
  await screen.findByText("현재 참여 중인 방이 없어요.");
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(fetch).toHaveBeenCalledWith(
    "/api/v1/room-sessions/current",
    expect.objectContaining({ method: "GET" }),
  );
});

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

test("배포 로그인은 예시 계정이나 인증 요청 없이 홈을 둘러볼 수 있다", async () => {
  open("/screens/login");
  await screen.findByRole("heading", { name: "로그인" });
  const email = screen.getByLabelText<HTMLInputElement>("이메일");
  expect(email.value).toBe("");
  expect(email.disabled).toBe(true);
  for (const name of ["Google로 계속하기", "인증번호 받기"]) {
    const button = screen.getByRole<HTMLButtonElement>("button", { name });
    expect(button.disabled).toBe(true);
    fireEvent.click(button);
  }
  fireEvent.click(screen.getByRole("link", { name: "홈 둘러보기" }));
  await screen.findByRole("heading", { name: "파티 찾기" });
  expect(location.pathname).toBe("/screens/home");
  expect(document.body.textContent).not.toMatch(
    /도윤|Alex|게임 중|모집 중인 파티|음성 연결됨/,
  );
  expect(fetch).not.toHaveBeenCalled();
});
test("게임 분류를 고르면 실제 방 설정에 선택한 게임을 넘긴다", async () => {
  open("/screens/home");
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
