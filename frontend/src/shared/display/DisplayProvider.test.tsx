import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { DisplayProvider, DisplaySelect } from "./DisplayProvider";
import { deviceLocale, storageKey, translate } from "./language";
import { copy } from "./copy";
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
});
test("기기 언어와 원어 사전에 빠진 항목이 없다", () => {
  expect(["ko-KR", "en-GB", "zh-Hant", "ja", "es"].map(deviceLocale)).toEqual([
    "ko",
    "en",
    "zh",
    "ja",
    "en",
  ]);
  for (const [key, words] of Object.entries(copy)) {
    expect(words.every((v) => v.trim().length > 0)).toBe(true);
    expect(translate("ko", key)).toBe(key);
  }
});
test("미리보기 취소는 기기 설정과 입력을 유지하고 저장만 선택을 바꾼다", () => {
  vi.spyOn(navigator, "language", "get").mockReturnValue("ko-KR");
  render(
    <DisplayProvider>
      <DisplaySelect />
      <input defaultValue="draft" />
    </DisplayProvider>,
  );
  const select = screen.getByRole("combobox");
  const choose = (value: string) =>
    fireEvent.change(select, { target: { value } });
  choose("ja");
  expect(document.documentElement.lang).toBe("ja");
  expect(localStorage.getItem(storageKey)).toBeNull();
  fireEvent.click(screen.getByText(/キャンセル/));
  expect(document.documentElement.lang).toBe("ko");
  choose("zh");
  fireEvent.click(screen.getByText(/保存/));
  expect(localStorage.getItem(storageKey)).toBe("zh");
  expect(screen.getByDisplayValue("draft")).toBeTruthy();
  choose("auto");
  fireEvent.click(screen.getByText(/저장/));
  expect(localStorage.getItem(storageKey)).toBe("auto");
});

test("저장할 수 없는 기기는 현재 실행에만 선택을 적용하고 경고한다", () => {
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new DOMException("blocked", "SecurityError");
  });
  render(
    <DisplayProvider>
      <DisplaySelect />
    </DisplayProvider>,
  );
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "en" } });
  fireEvent.click(screen.getByText(/Save/));
  expect(screen.getByRole("status").textContent).toBe(
    translate("en", "기기에 저장할 수 없어 이번에만 적용했어요."),
  );
  expect(document.documentElement.lang).toBe("en");
  expect(localStorage.getItem(storageKey)).toBeNull();
});

test("기기 언어 변경은 자동 선택일 때만 반영한다", () => {
  const device = vi
    .spyOn(navigator, "language", "get")
    .mockReturnValue("ko-KR");
  render(
    <DisplayProvider>
      <DisplaySelect />
    </DisplayProvider>,
  );
  device.mockReturnValue("ja");
  fireEvent(window, new Event("languagechange"));
  expect(document.documentElement.lang).toBe("ja");
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "en" } });
  fireEvent.click(screen.getByText(/Save/));
  device.mockReturnValue("zh");
  fireEvent(window, new Event("languagechange"));
  expect(document.documentElement.lang).toBe("en");
});
