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
