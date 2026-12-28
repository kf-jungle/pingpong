import { act, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { App } from "./App";

test("첫 화면에 서비스 이름이 보인다", async () => {
  render(<App />);
  await act(() => vi.dynamicImportSettled());

  expect(
    await screen.findByRole("heading", { name: "PingPong" }),
  ).toBeDefined();
});
