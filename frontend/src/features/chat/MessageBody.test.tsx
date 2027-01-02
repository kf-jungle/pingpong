import { afterEach, expect, onTestFinished, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { ChatComposer } from "./ChatComposer";
import { Body } from "./MessageBody";
import { emptyDraft } from "./mentionDraft";
afterEach(cleanup);
test("서식 10종과 코드 내부 문법, 미완성 표식 및 HTML 텍스트를 구분한다", () => {
  const text = [
    "**굵게**",
    "*기울임*",
    "__밑줄__",
    "~~취소~~",
    "- 항목",
    "# 제목",
    "> 인용",
    "`@everyone`",
    "```**그대로**```",
    "||숨김||",
    "<img>",
    "**미완성",
  ].join("\n");
  const { container } = render(
    <Body text={text} names={new Map()} user="me" />,
  );
  for (const [selector, content] of Object.entries({
    b: "굵게",
    i: "기울임",
    u: "밑줄",
    s: "취소",
    ".chat-heading": "제목",
    ".chat-cite": "인용",
    "code.chat-block": "**그대로**",
    code: "@everyone",
  }))
    expect(container.querySelector(selector)?.textContent).toBe(content);
  expect(container.querySelector("mark,img")).toBeNull();
  expect(container.textContent).toContain("• 항목");
  expect(container.textContent).toContain("**미완성");
  expect(container.textContent).not.toContain("숨김");
  fireEvent.click(screen.getByRole("button", { name: "스포일러" }));
  expect(container.textContent).toContain("숨김");
});
test("역할·전체 멘션과 채널 선택 후 굵게 단축키를 써도 ID가 유지된다", () => {
  const send = vi.fn();
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
    configurable: true,
    value: vi.fn(),
  });
  onTestFinished(() => {
    Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
  });
  function Editor() {
    const [draft, change] = useState(emptyDraft);
    return (
      <ChatComposer
        members={[
          { userId: "&r_1", nickname: "공략", tag: "역할" },
          { userId: "@everyone", nickname: "everyone", tag: "전체" },
        ]}
        channels={[{ userId: "#c_1", nickname: "일반", tag: "채널" }]}
        draft={draft}
        change={change}
        send={send}
      />
    );
  }
  render(<Editor />);
  const box = screen.getByRole("textbox") as HTMLTextAreaElement;
  for (const [key, label] of [
    ["@공", "공략#역할"],
    ["@ev", "everyone#전체"],
    ["#일", "일반#채널"],
  ]) {
    fireEvent.change(box, { target: { value: box.value + key } });
    fireEvent.click(screen.getByRole("button", { name: label }));
  }
  box.focus();
  box.setSelectionRange(0, 3);
  fireEvent.select(box);
  fireEvent.keyDown(box, { key: "b", ctrlKey: true });
  fireEvent.keyDown(box, { key: "Enter" });
  expect(send).toHaveBeenCalledWith("**<@&r_1>** @everyone <#c_1>");
});

test("흐리게 가린 스포일러는 키보드로 선택한 부분만 열고, 원문이 바뀌면 다시 가린다", () => {
  const body = (text: string) => (
    <Body text={text} names={new Map()} user="me" />
  );
  const { container, rerender } = render(body("||하나|| 그리고 ||둘\n셋||"));
  const [first, second] = screen.getAllByRole("button", { name: "스포일러" });
  expect(container.textContent).not.toMatch(/하나|둘|셋/);
  expect(second.textContent).toContain("\n");
  fireEvent.keyDown(second, { key: " " });
  expect(container.textContent).toContain("둘\n셋");
  expect(container.textContent).not.toContain("하나");
  fireEvent.keyDown(first, { key: "Enter" });
  expect(container.textContent).toContain("하나");
  rerender(body("||변경||"));
  expect(container.textContent).not.toContain("변경");
});
