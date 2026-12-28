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

test.each(["7K2-M9Q", "demo-party-invite", "https://other.example/i/example"])(
  "시연 코드와 다른 사이트의 초대는 받지 않는다 (%s)",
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

test.each([
  ["012-345", "012345"],
  [location.origin + "/i/test-link", "test-link"],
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
