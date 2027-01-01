import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { App } from "../../App";
import { NoticeText } from "./ConsentNotice";

vi.mock("../room/RoomRealtime", () => ({
  RoomRealtime: () => <p>방 연결</p>,
}));

const request = vi.fn<typeof fetch>(() =>
  Promise.reject(new TypeError("offline")),
);

beforeEach(() => {
  // 개발 서버는 로그인 확인을 건너뛴다. 배포한 웹과 같은 경로로 확인한다.
  vi.stubEnv("DEV", false);
  vi.stubGlobal("fetch", request);
  request.mockClear();
});

afterEach(() => {
  window.history.replaceState(null, "", "/");
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

test("개인정보 안내는 로그인 확인이나 방 연결 없이 바로 열린다", () => {
  window.history.replaceState(null, "", "/privacy");
  render(<App />);
  expect(screen.getByRole("heading", { name: "개인정보 안내" })).toBeDefined();
  expect(
    screen.getByRole("row", { name: /목소리 샘플.*방이 모두 빌 때까지/ }),
  ).toBeDefined();
  expect(
    screen.getByRole("row", {
      name: /통화 중 자동 등록.*3초.*이번 방에서만.*삭제/,
    }),
  ).toBeDefined();
  expect(
    screen.getByText(/자동 등록에 따로 동의해 모은 3초를 제외/),
  ).toBeDefined();
  for (const name of [
    /채팅과 개인 메시지.*삭제할 때까지/,
    /파티 초대.*초대 기록은 남음/,
    /알림 설정.*서버를 탈퇴/,
    /알림 중복 방지.*24시간/,
  ]) {
    expect(screen.getByRole("row", { name })).toBeDefined();
  }
  expect(document.title).toBe("개인정보 안내 · PingPong");
  expect(screen.queryByText("방 연결")).toBeNull();
  expect(request).not.toHaveBeenCalled();
});

test("다른 화면은 지금처럼 방 연결과 로그인 확인을 시작한다", () => {
  render(<App />);
  expect(screen.getByText("방 연결")).toBeDefined();
  expect(request).toHaveBeenCalledWith(
    expect.stringMatching(/\/me$/),
    expect.objectContaining({ method: "GET" }),
  );
});

test("동의 내용에서 개인정보 안내를 새 탭으로 연다", () => {
  render(<NoticeText paragraphs={["동의 내용"]} />);
  const link = screen.getByRole("link", { name: /개인정보 안내/ });
  expect(link.getAttribute("href")).toBe("/privacy");
  expect(link.getAttribute("target")).toBe("_blank");
});
