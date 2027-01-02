import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, expect, test, vi } from "vitest";
import { initial, update } from "../../app/store";
import { GuestScreen } from "./GuestScreen";

afterEach(() => {
  cleanup();
  update(initial, true);
  vi.unstubAllGlobals();
});

function renderEntry(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <GuestScreen />
    </MemoryRouter>,
  );
  fireEvent.click(screen.getByRole("button", { name: "게스트 이용약관 보기" }));
  fireEvent.click(
    screen.getByRole("button", { name: "음성 사용 및 AI 통역 처리 동의 보기" }),
  );
}

test("시연 입장에 기존 시연 동의문과 버전을 유지한다", () => {
  renderEntry("/screens/guest");
  expect(screen.getByText("게스트 초대 · 통화 시연")).toBeTruthy();
  expect(screen.getByText(/이 화면은 모의 통화입니다/)).toBeTruthy();
  expect(
    screen.getByText(
      /이 동의는 실제 AI 처리나 목소리 등록·복제에 사용하지 않습니다/,
    ),
  ).toBeTruthy();
  expect(screen.getByText("동의문 버전 guest-v6")).toBeTruthy();
  expect(screen.queryByText(/음성 사용과 AI 통역 처리에 동의해야/)).toBeNull();
});

test("실제 초대 입장은 실제 안내를 보여 주고 시연 영수증 없이 R026을 호출한다", async () => {
  update({
    code: "004211",
    nickname: "손님",
    invitePreview: {
      code: "004211",
      name: "초대받은 방",
      participants: 1,
      capacity: 2,
    },
  });
  const transport = vi
    .fn()
    .mockResolvedValue(
      Response.json({ code: "NOT_IMPLEMENTED" }, { status: 501 }),
    );
  vi.stubGlobal("fetch", transport);
  renderEntry("/screens/code-ok");
  expect(screen.getByText("게스트 초대 · 실제 방 입장")).toBeTruthy();
  expect(screen.getByText(/실제 통화방에 입장합니다/)).toBeTruthy();
  expect(
    screen.getByText(/개인 목소리 등록·복제와 대화 기록 저장은 선택/),
  ).toBeTruthy();
  expect(screen.getByText(/용어집에 등록한 관련 용어와 뜻/)).toBeTruthy();
  expect(screen.getByText(/직접 적은 글과 .* OpenAI로 보내/)).toBeTruthy();
  expect(screen.getByText("동의문 버전 room-entry-v6")).toBeTruthy();
  expect(
    screen.queryByText(
      /이 동의는 실제 AI 처리나 목소리 등록·복제에 사용하지 않습니다/,
    ),
  ).toBeNull();
  expect(screen.queryByText("동의문 버전 guest-v6")).toBeNull();
  expect(transport).not.toHaveBeenCalled();
  fireEvent.click(
    screen.getByRole("button", { name: "필수 항목 모두 동의하고 입장하기" }),
  );
  await waitFor(() => expect(transport).toHaveBeenCalledTimes(1));
  const [path, init] = transport.mock.calls[0];
  expect(path).toBe("/api/v1/invites/004211/join");
  expect(JSON.parse(init.body).consents).toEqual({
    ai_processing: true,
    voice_sample: false,
    transcript: false,
  });
  await waitFor(() =>
    expect(screen.getByRole("alert").textContent).toContain("준비 중"),
  );
});
