import { MemoryRouter } from "react-router";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { SanctionScreen } from "./SanctionScreen";
import { BansScreen } from "./BansScreen";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function checkDialog(title: string, action: string) {
  const dialog = within(screen.getByRole("dialog", { name: title }));
  const input = dialog.getByRole("textbox", {
    name: action + " 사유",
  }) as HTMLInputElement;
  expect(input.value).toBe("");
  expect(input.required).toBe(true);
  fireEvent.change(input, { target: { value: "확인용 사유" } });
  expect(
    dialog.getByRole("button", { name: action }).hasAttribute("disabled"),
  ).toBe(true);
  return dialog;
}

test("기간과 조치 표시가 일치하고 차단 취소 후 이전 선택을 복원하며 전송하지 않는다", () => {
  const send = vi.fn();
  vi.stubGlobal("fetch", send);
  render(
    <MemoryRouter initialEntries={["/screens/sanction"]}>
      <SanctionScreen />
    </MemoryRouter>,
  );
  for (const period of ["10분", "1시간", "하루", "일주일"]) {
    const option = screen.getByRole("button", { name: period });
    fireEvent.click(option);
    expect(option.getAttribute("aria-pressed")).toBe("true");
    expect(
      screen
        .getByRole("button", { name: period + " 타임아웃" })
        .hasAttribute("disabled"),
    ).toBe(true);
  }
  const timeoutReason = screen.getByRole("textbox", { name: "타임아웃 사유" });
  fireEvent.change(timeoutReason, { target: { value: "기간 확인" } });
  const kick = screen.getByRole("radio", { name: /내보내기/ });
  fireEvent.click(kick);
  const kickReason = screen.getByRole("textbox", {
    name: "내보내기 사유",
  }) as HTMLInputElement;
  expect(kickReason.value).toBe("");
  fireEvent.change(kickReason, { target: { value: "퇴장 확인" } });
  expect(
    screen.getByRole("button", { name: "내보내기" }).hasAttribute("disabled"),
  ).toBe(true);
  const ban = screen.getByRole("radio", { name: /차단/ });
  for (let i = 0; i < 2; i++) {
    fireEvent.click(ban);
    expect(ban.getAttribute("aria-checked")).toBe("true");
    expect(ban.querySelector(".ck.on")).not.toBeNull();
    const dialog = checkDialog("Zoe 님 차단", "차단");
    expect(
      dialog.getByText(/통화가 종료.*서버와 채팅 기록.*재가입/),
    ).toBeTruthy();
    if (i === 0) {
      const input = dialog.getByRole("textbox");
      fireEvent.keyDown(input, { key: "Escape", isComposing: true });
      expect(dialog.getByRole("textbox")).toBe(input);
      expect(screen.getByRole("dialog", { name: "Zoe 님 차단" })).toBeTruthy();
      expect(fireEvent.keyDown(document.body, { key: "Escape" })).toBe(false);
    } else fireEvent.click(dialog.getByRole("button", { name: "취소" }));
    expect(screen.queryByRole("dialog", { name: "Zoe 님 차단" })).toBeNull();
    expect(
      (
        screen.getByRole("textbox", {
          name: "내보내기 사유",
        }) as HTMLInputElement
      ).value,
    ).toBe("퇴장 확인");
    expect(kick.getAttribute("aria-checked")).toBe("true");
    expect(kick.querySelector(".ck.on")).not.toBeNull();
  }
  fireEvent.click(screen.getByRole("radio", { name: /타임아웃/ }));
  expect(
    screen.getByRole("button", { name: "일주일" }).getAttribute("aria-pressed"),
  ).toBe("true");
  expect(
    (screen.getByRole("textbox", { name: "타임아웃 사유" }) as HTMLInputElement)
      .value,
  ).toBe("기간 확인");
  expect(send).not.toHaveBeenCalled();
});

test("해제 대상별 사유는 창 밖 Esc와 취소 시 지워지고 실제 요청이 발생하지 않는다", () => {
  const send = vi.fn();
  vi.stubGlobal("fetch", send);
  render(
    <MemoryRouter initialEntries={["/screens/bans"]}>
      <BansScreen />
    </MemoryRouter>,
  );
  const buttons = screen.getAllByRole("button", { name: "차단 해제" });
  for (const [index, target] of [
    "林然 #8046",
    "하람 #6104",
    "Bruno #5527",
  ].entries()) {
    const title = target + " 님 차단 해제";
    for (const escape of [true, false]) {
      fireEvent.click(buttons[index]);
      const dialog = checkDialog(title, "차단 해제");
      if (escape)
        expect(fireEvent.keyDown(document.body, { key: "Escape" })).toBe(false);
      else fireEvent.click(dialog.getByRole("button", { name: "취소" }));
      expect(screen.queryByRole("dialog", { name: title })).toBeNull();
    }
  }
  expect(send).not.toHaveBeenCalled();
});
