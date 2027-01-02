import { afterEach, expect, test, vi } from "vitest";
import {
  render,
  act,
  fireEvent,
  screen,
  cleanup,
  waitFor,
} from "@testing-library/react";
import { useAudio } from "../call/audioSettings";
import { useRoomCall } from "../room/roomCall";
import { DeviceRuntime } from "./DeviceRuntime";
import { KeyPanel, DisplayPanel } from "./DevicePanels";
import {
  changeKeys,
  defaults,
  effective,
  initial,
  ownerKey,
  readDevice,
  useDevice,
} from "./device";
import { setGuest, setMember } from "../account/account";
import type { Member } from "../account/accountApi";

afterEach(() => {
  cleanup();
  useRoomCall.setState({ call: null });
  useAudio.setState({ transmit: "auto", talkKey: "", deafened: false });
  setGuest();
  localStorage.clear();
  delete window.pingpongDesktop;
  vi.restoreAllMocks();
});

test("표시 설정은 재시작 때 복원하고 계정 전환과 손상된 값은 분리한다", () => {
  const view = render(
    <>
      <DeviceRuntime />
      <DisplayPanel />
    </>,
  );
  fireEvent.click(screen.getByText("다크"));
  fireEvent.click(screen.getByText("크게"));
  expect(document.documentElement.dataset.theme).toBe("dark");
  expect(readDevice(ownerKey()).size).toBe("large");
  act(() => setMember({ userId: "test" } as Member));
  expect(useDevice.getState().prefs).toEqual(initial);
  localStorage.setItem(ownerKey(), "{");
  expect(readDevice(ownerKey())).toEqual(initial);
  act(() => setGuest());
  expect(document.documentElement.dataset.textSize).toBe("large");
  view.unmount();
  render(<DeviceRuntime />);
  expect(document.documentElement.dataset.theme).toBe("dark");
});
test("저장소가 막혀도 현재 창에 적용하고 정상 저장값은 보존한다", () => {
  render(
    <>
      <DeviceRuntime />
      <DisplayPanel />
    </>,
  );
  fireEvent.click(screen.getByText("라이트"));
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new Error();
  });
  fireEvent.click(screen.getByText("다크"));
  expect(document.documentElement.dataset.theme).toBe("dark");
  expect(readDevice(ownerKey()).theme).toBe("light");
  expect(screen.getByText(/이번 접속/)).toBeTruthy();
});
test("말하기 키와 조합키 양쪽에서 충돌을 막고 입력 취소 후 기존 값을 보존한다", async () => {
  render(
    <>
      <DeviceRuntime />
      <KeyPanel />
    </>,
  );
  fireEvent.change(screen.getByLabelText("마이크 전송 방식"), {
    target: { value: "press" },
  });
  fireEvent.keyDown(window, { code: "F7", key: "F7" });
  expect(screen.getByText(/에이전트 호출에 지정/)).toBeTruthy();
  fireEvent.keyDown(window, { code: "KeyV", key: "v" });
  expect(useAudio.getState().talkKey).toBe("KeyV");
  fireEvent.click(
    screen.getByRole("button", { name: /마이크 켜기 .* 단축키 지정/ }),
  );
  fireEvent.keyDown(window, { code: "KeyV", key: "v", altKey: true });
  expect((await screen.findByRole("alert")).textContent).toMatch(
    /눌러서 말하기/,
  );
  fireEvent.keyDown(window, { code: "Escape", key: "Escape" });
  expect(useDevice.getState().editing).toBeNull();
  expect(effective(defaults, "F7").agent).toBe("");
});
test("등록 실패와 중복은 이전 키를 지키고 직접 해제한 키는 다시 등록하지 않는다", async () => {
  const shortcuts = vi.fn().mockResolvedValue([]);
  window.pingpongDesktop = { call: vi.fn(), shortcuts };
  render(<DeviceRuntime />);
  await act(async () => {
    expect(await changeKeys({ ...defaults, mic: "F7" }, "mic")).toMatch(
      /다른 동작/,
    );
    shortcuts.mockResolvedValueOnce(["agent"]);
    expect(await changeKeys({ ...defaults, agent: "F8" }, "agent")).toMatch(
      /기존 설정/,
    );
    expect(useDevice.getState().prefs.keys.agent).toBe("F7");
    expect(await changeKeys({ ...defaults, agent: "" }, "agent")).toBe("");
  });
  expect(readDevice(ownerKey()).keys.agent).toBe("");
});
test("통화 중에만 듣기를 바꾸고 길게 누르기와 편집 중 입력은 무시한다", async () => {
  render(<DeviceRuntime />);
  const press = (repeat = false) =>
    fireEvent.keyDown(window, { key: "F10", code: "F10", repeat });
  press();
  expect(useAudio.getState().deafened).toBe(false);
  act(() =>
    useRoomCall.setState({
      call: {
        connection: "connected",
        micOn: false,
        interpretation: "off",
        speaking: [],
        soundBlocked: false,
        volumes: {},
      },
    }),
  );
  press();
  press(true);
  expect(useAudio.getState().deafened).toBe(true);
  fireEvent.keyDown(window, { key: "F7", code: "F7" });
  expect(screen.getByRole("status").textContent).toMatch(/마이크가 꺼져/);
  act(() => useDevice.setState({ editing: "mic" }));
  press();
  expect(useAudio.getState().deafened).toBe(true);
  act(() => useRoomCall.setState({ call: null }));
  await waitFor(() => expect(screen.queryByRole("status")).toBeNull());
});

test("전역 키 변경 후 이전 이벤트를 무시하고 재연결과 퇴장에서 해제한다", async () => {
  const shortcuts = vi.fn().mockResolvedValue([]);
  const toggleOverlay = vi.fn();
  let dispatch: (action: "overlay" | "listen", key: string) => void = () => {};
  window.pingpongDesktop = {
    call: vi.fn(),
    shortcuts,
    toggleOverlay,
    onShortcut: (fn) => {
      dispatch = fn;
      return () => {
        dispatch = () => {};
      };
    },
  };
  const connected = {
    connection: "connected" as const,
    participantSid: "active",
    micOn: false,
    interpretation: "off" as const,
    speaking: [],
    soundBlocked: false,
    volumes: {},
  };
  render(<DeviceRuntime />);
  await act(async () => {
    useRoomCall.setState({ call: connected });
  });
  expect(shortcuts).toHaveBeenLastCalledWith(defaults, false);
  await act(async () => {
    await changeKeys({ ...defaults, overlay: "F8", listen: "F6" }, "overlay");
  });
  act(() => {
    dispatch("listen", "F10");
    dispatch("overlay", "F8");
  });
  expect(toggleOverlay).toHaveBeenCalledOnce();
  expect(useAudio.getState().deafened).toBe(false);
  await act(async () => {
    useRoomCall.setState({
      call: { ...connected, connection: "reconnecting" },
    });
  });
  expect(shortcuts).toHaveBeenLastCalledWith(null, false);
  act(() => dispatch("overlay", "F8"));
  expect(toggleOverlay).toHaveBeenCalledOnce();
  await act(async () => {
    useRoomCall.setState({ call: connected });
  });
  act(() => dispatch("listen", "F6"));
  expect(useAudio.getState().deafened).toBe(true);
  await act(async () => {
    useRoomCall.setState({ call: null });
  });
  expect(shortcuts).toHaveBeenLastCalledWith(null, false);
});

test("메시지 검색 버튼이 있는 대화에서만 검색을 열고 조합 중인 글과 서식 키를 보존한다", () => {
  const clicked = vi.fn();
  const view = render(
    <>
      <DeviceRuntime />
      <button aria-label="메시지 검색" onClick={clicked} />
    </>,
  );
  const press = (code: string, isComposing = false) =>
    fireEvent.keyDown(window, { code, ctrlKey: true, isComposing });
  expect(press("KeyF", true)).toBe(true);
  expect(press("KeyB")).toBe(true);
  expect(press("KeyF")).toBe(false);
  expect(clicked).toHaveBeenCalledOnce();
  view.rerender(<DeviceRuntime />);
  expect(press("KeyF")).toBe(true);
});
