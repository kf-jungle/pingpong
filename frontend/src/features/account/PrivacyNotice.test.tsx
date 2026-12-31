import { cleanup, render, screen } from "@testing-library/react";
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
  cleanup();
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

test("복제할 때 발화별로 측정하는 값과 저장 여부를 안내한다", () => {
  window.history.replaceState(null, "", "/privacy");
  render(<App />);
  expect(
    screen.getByText(
      /복제를 켜면.*음높이.*소리 크기.*말하기 속도.*저장하지 않습니다/,
    ),
  ).toBeDefined();
  expect(request).not.toHaveBeenCalled();
});

test("동의 내용에서 개인정보 안내를 새 탭으로 연다", () => {
  render(<NoticeText paragraphs={["동의 내용"]} />);
  const link = screen.getByRole("link", { name: /개인정보 안내/ });
  expect(link.getAttribute("href")).toBe("/privacy");
  expect(link.getAttribute("target")).toBe("_blank");
});
