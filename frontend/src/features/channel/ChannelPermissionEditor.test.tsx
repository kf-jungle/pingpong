import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { ChannelPermissionEditor } from "./ChannelPermissionEditor";
import type { PermissionSettings } from "./channelPermissionApi";

afterEach(cleanup);
const targets = [
  { id: "admin", name: "관리자", kind: "기본 역할" },
  { id: "everyone", name: "모두", kind: "서버 멤버" },
  { id: "role:staff", name: "운영진", kind: "역할" },
  { id: "user:1", name: "하늘", kind: "개인" },
];
const initial: PermissionSettings = {
  configured: true,
  privateChannel: true,
  rules: [{ target: "admin", action: "read", allowed: true }],
};
function editor(
  save: (settings: PermissionSettings) => Promise<void>,
  owner = true,
  settings = initial,
) {
  render(
    <ChannelPermissionEditor
      initial={settings}
      save={save}
      owner={owner}
      targets={targets}
    />,
  );
}
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const click = (name: string | RegExp) => fireEvent.click(button(name));
const read = (name: string) =>
  within(screen.getByRole("group", { name: "채널 읽기" })).getByRole("button", {
    name,
  });

test("소유자가 아니면 대상과 변경 버튼을 노출하지 않는다", () => {
  editor(vi.fn(), false);
  expect(screen.queryByRole("button")).toBeNull();
  expect(screen.queryByText("하늘")).toBeNull();
});
test("개인 거부와 관리자 상속을 함께 저장하고 실패 시 같은 초안으로 재시도한다", async () => {
  const save = vi
    .fn()
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValue(undefined);
  editor(save);
  fireEvent.click(read("상속"));
  click(/하늘/);
  fireEvent.click(read("거부"));
  click("변경 저장");
  await screen.findByRole("alert");
  expect(read("거부").getAttribute("aria-pressed")).toBe("true");
  click("다시 저장");
  await screen.findByText("시안에 저장했습니다.");
  expect(save).toHaveBeenCalledTimes(2);
  expect(save.mock.calls[0][0]).toEqual({
    privateChannel: true,
    configured: true,
    rules: [{ target: "user:1", action: "read", allowed: false }],
  });
  expect(save.mock.calls[1][0]).toEqual(save.mock.calls[0][0]);
  fireEvent.click(read("허용"));
  click("되돌리기");
  expect(read("거부").getAttribute("aria-pressed")).toBe("true");
});
test.each([true, false])(
  "초기화는 저장 전까지 취소할 수 있고 비공개 상태 %s 를 유지한다",
  async (privateChannel) => {
    const save = vi.fn().mockResolvedValue(undefined);
    editor(save, true, {
      ...initial,
      privateChannel,
      rules: privateChannel
        ? initial.rules
        : [
            ...initial.rules,
            { target: "everyone", action: "read", allowed: true },
          ],
    });
    click("초기화");
    expect(save).not.toHaveBeenCalled();
    click("되돌리기");
    expect(read("허용").getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("switch"));
    click("초기화");
    expect(screen.getByRole("switch").getAttribute("aria-checked")).toBe(
      String(privateChannel),
    );
    click("변경 저장");
    await screen.findByText("시안에 저장했습니다.");
    expect(save).toHaveBeenCalledWith(
      {
        privateChannel,
        configured: privateChannel,
        rules: [],
      },
      true,
    );
  },
);
test("비공개로 전환하면 전체 허용만 제거하고 저장 중 중복 제출을 막는다", async () => {
  let finish!: () => void;
  const save = vi.fn(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  editor(save, true, {
    ...initial,
    privateChannel: false,
    rules: [
      ...initial.rules,
      { target: "everyone", action: "write", allowed: true },
      { target: "everyone", action: "read", allowed: true },
    ],
  });
  click(/모두/);
  fireEvent.click(screen.getByRole("switch"));
  expect((read("허용") as HTMLButtonElement).disabled).toBe(false);
  expect(read("거부").getAttribute("aria-pressed")).toBe("true");
  click("변경 저장");
  click("변경 저장");
  expect(save).toHaveBeenCalledTimes(1);
  expect(save).toHaveBeenCalledWith(
    {
      ...initial,
      rules: [
        ...initial.rules,
        { target: "everyone", action: "read", allowed: false },
      ],
    },
    false,
  );
  finish();
  await waitFor(() =>
    expect(screen.getByText("시안에 저장했습니다.")).toBeTruthy(),
  );
});

test("모두 읽기와 비공개를 양방향으로 바꿔도 개인·역할 예외와 관리자 권한을 보존한다", async () => {
  const save = vi.fn().mockResolvedValue(undefined);
  const exceptions: PermissionSettings["rules"] = [
    ...initial.rules,
    { target: "role:staff", action: "write", allowed: true },
    { target: "user:1", action: "read", allowed: false },
  ];
  editor(save, true, {
    configured: true,
    privateChannel: false,
    rules: [
      ...exceptions,
      { target: "everyone", action: "read", allowed: true },
      { target: "everyone", action: "write", allowed: true },
    ],
  });
  click(/모두/);
  const toggle = screen.getByRole("switch");
  fireEvent.click(read("거부"));
  expect(toggle.getAttribute("aria-checked")).toBe("true");
  fireEvent.click(read("허용"));
  expect(toggle.getAttribute("aria-checked")).toBe("false");
  fireEvent.click(toggle);
  expect(read("거부").getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(toggle);
  expect(read("허용").getAttribute("aria-pressed")).toBe("true");
  click("변경 저장");
  await screen.findByText("시안에 저장했습니다.");
  expect(save).toHaveBeenCalledWith(
    {
      privateChannel: false,
      configured: true,
      rules: [
        ...exceptions,
        { target: "everyone", action: "read", allowed: true },
      ],
    },
    false,
  );
});

test("기존 설정에 전체 읽기가 없으면 초기화로 공개하지 않고 비공개로 교체한다", async () => {
  const save = vi.fn().mockResolvedValue(undefined);
  editor(save, true, { ...initial, privateChannel: false });
  click(/모두/);
  expect(screen.getByRole("switch").getAttribute("aria-checked")).toBe("true");
  expect(read("거부").getAttribute("aria-pressed")).toBe("true");
  expect((button("변경 저장") as HTMLButtonElement).disabled).toBe(true);
  expect(save).not.toHaveBeenCalled();
  fireEvent.click(read("허용"));
  click("초기화");
  expect(screen.getByRole("switch").getAttribute("aria-checked")).toBe("true");
  expect(read("거부").getAttribute("aria-pressed")).toBe("true");
  click("변경 저장");
  await screen.findByText("시안에 저장했습니다.");
  expect(save).toHaveBeenCalledWith(
    { privateChannel: true, configured: true, rules: [] },
    false,
  );
});

test("이전 설정에서 비공개를 꺼도 전체 쓰기 허용은 되살리지 않고 예외를 유지한다", async () => {
  const save = vi.fn().mockResolvedValue(undefined);
  const exceptions: PermissionSettings["rules"] = [
    ...initial.rules,
    { target: "role:staff", action: "write", allowed: true },
    { target: "user:1", action: "read", allowed: false },
  ];
  editor(save, true, {
    configured: true,
    privateChannel: false,
    rules: [
      ...exceptions,
      { target: "everyone", action: "read", allowed: false },
      { target: "everyone", action: "write", allowed: true },
    ],
  });
  const toggle = screen.getByRole("switch");
  expect(toggle.getAttribute("aria-checked")).toBe("true");
  fireEvent.click(toggle);
  expect(toggle.getAttribute("aria-checked")).toBe("false");
  click("변경 저장");
  await screen.findByText("시안에 저장했습니다.");
  expect(save).toHaveBeenCalledWith(
    {
      configured: true,
      privateChannel: false,
      rules: [
        ...exceptions,
        { target: "everyone", action: "read", allowed: true },
      ],
    },
    false,
  );
});
