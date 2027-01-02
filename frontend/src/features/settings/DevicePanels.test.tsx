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
import { useTalkKey } from "../call/pushToTalk";
import * as controls from "../room/roomCall";
import * as settings from "../room/roomSettings";
import { useRoomSession } from "../room/roomSession";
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
  useRoomSession.setState({ mySettings: null });
  settings.useRoomSettings.setState({ pending: {} });
  useAudio.setState({
    notice: "",
    transmit: "auto",
    talkKey: "",
    deafened: false,
  });
  setGuest();
  localStorage.clear();
  delete window.pingpongDesktop;
  vi.useRealTimers();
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

const inCall = {
  connection: "connected" as const,
  participantSid: "here",
  micOn: true,
  interpretation: "off" as const,
  speaking: [],
  soundBlocked: false,
  volumes: {},
};
const keyDown = (code: string) =>
  fireEvent.keyDown(window, { key: code, code });

test("일부 저장값이 깨져도 해제한 호출 키와 화면 설정은 복원한다", () => {
  const keys = {
    ...defaults,
    agent: "",
    mic: "CommandOrControl+Q",
    overlay: "F10",
  };
  localStorage.setItem(
    ownerKey(),
    JSON.stringify({ theme: "dark", size: "large", keys }),
  );
  expect(readDevice(ownerKey())).toEqual({
    theme: "dark",
    size: "large",
    keys: { ...defaults, agent: "" },
  });
});

test("호출 성공 후 PTT 키를 안내하고 대기 중에는 마이크를 열지 않는다", async () => {
  vi.useFakeTimers();
  const wake = vi.spyOn(controls, "wakeRoomAgent").mockResolvedValue("ready");
  useAudio.setState({ transmit: "press", talkKey: "KeyV" });
  useRoomCall.setState({ call: inCall });
  render(<DeviceRuntime />);
  await act(async () => {
    keyDown("F7");
    keyDown("F7");
  });
  expect(wake).toHaveBeenCalledOnce();
  expect(screen.getByRole("status").textContent).toContain("V 키");
  expect(useTalkKey.getState().pressed).toBe(false);
  act(() => {
    vi.advanceTimersByTime(5000);
  });
  expect(screen.queryByRole("status")).toBeNull();
  wake.mockResolvedValueOnce("busy").mockRejectedValueOnce(new Error());
  await act(async () => {
    keyDown("F7");
  });
  expect(screen.getByRole("status").textContent).toContain("진행 중");
  await act(async () => {
    keyDown("F7");
  });
  expect(screen.getByRole("status").textContent).toContain("호출어");
});

test("호출 중 음소거했다가 다시 켜도 이전 응답으로 대기를 표시하지 않는다", async () => {
  const wake = vi.spyOn(controls, "wakeRoomAgent").mockResolvedValue("ready");
  useRoomCall.setState({ call: inCall });
  render(<DeviceRuntime />);
  await act(async () => {
    keyDown("F7");
    useRoomCall.setState({ call: { ...inCall, micOn: false } });
    useRoomCall.setState({ call: inCall });
  });
  expect(wake).toHaveBeenCalledOnce();
  expect(screen.queryByRole("status")).toBeNull();
});

test("말하기 중 입력칸 이동, 단축키 편집, 재접속 직후에는 다시 누를 때까지 닫는다", () => {
  vi.spyOn(document, "hasFocus").mockReturnValue(true);
  useAudio.setState({ transmit: "press", talkKey: "KeyV" });
  useRoomCall.setState({ call: inCall });
  render(
    <>
      <DeviceRuntime />
      <input />
    </>,
  );
  const pressed = () => useTalkKey.getState().pressed;
  keyDown("KeyV");
  expect(pressed()).toBe(true);
  const field = screen.getByRole("textbox");
  field.focus();
  expect(pressed()).toBe(false);
  keyDown("KeyV");
  expect(pressed()).toBe(false);
  field.blur();
  keyDown("KeyV");
  expect(pressed()).toBe(true);
  act(() => useDevice.setState({ editing: "mic" }));
  expect(pressed()).toBe(false);
  act(() => useDevice.setState({ editing: null }));
  keyDown("KeyV");
  expect(pressed()).toBe(true);
  act(() =>
    useRoomCall.setState({ call: { ...inCall, connection: "reconnecting" } }),
  );
  expect(pressed()).toBe(false);
  act(() => useRoomCall.setState({ call: inCall }));
  fireEvent.keyDown(window, { code: "KeyV", repeat: true });
  expect(pressed()).toBe(false);
  keyDown("KeyV");
  expect(pressed()).toBe(true);
  fireEvent.keyUp(window, { code: "KeyV" });
  expect(pressed()).toBe(false);
});

test("F9는 통역 저장 중에 중복 요청하지 않고 마이크는 지정한 키로만 제어한다", async () => {
  const mic = vi.spyOn(controls, "setRoomMicrophone").mockResolvedValue();
  const translate = vi
    .spyOn(settings, "setRoomInterpretationEnabled")
    .mockImplementation(() => {});
  useRoomSession.setState({
    mySettings: {
      speakLang: "ko",
      listenLang: "en",
      interpretationOn: true,
      voiceCloneOn: false,
    },
  });
  useRoomCall.setState({ call: inCall });
  render(<DeviceRuntime />);
  keyDown("F9");
  expect(translate).toHaveBeenCalledWith(false);
  settings.useRoomSettings.setState({ pending: { interpretationOn: false } });
  keyDown("F9");
  expect(translate).toHaveBeenCalledOnce();
  keyDown("F8");
  expect(mic).not.toHaveBeenCalled();
  await act(async () => {
    await changeKeys({ ...defaults, mic: "F8" }, "mic");
  });
  keyDown("F8");
  expect(mic).toHaveBeenCalledWith(false);
});

test("키 지정 실패 후 Esc를 누르면 오류가 사라지고 기존 키는 유지된다", async () => {
  render(
    <>
      <DeviceRuntime />
      <KeyPanel />
    </>,
  );
  fireEvent.click(
    screen.getByRole("button", { name: /AI 에이전트 호출 단축키 F7/ }),
  );
  keyDown("F9");
  expect(await screen.findByRole("alert")).toBeTruthy();
  keyDown("Escape");
  expect(screen.queryByRole("alert")).toBeNull();
  expect(useDevice.getState().prefs.keys.agent).toBe("F7");
});

test("앱에서 입력칸으로 돌아오면 전역 말하기 키를 뗐다가 다시 눌러야 한다", async () => {
  let send: (down: boolean) => void = () => {};
  const watchKey = vi.fn().mockResolvedValue(true);
  window.pingpongDesktop = {
    call: vi.fn(),
    watchKey,
    onKey: (listener) => {
      send = listener;
    },
  };
  vi.spyOn(document, "hasFocus").mockReturnValue(true);
  useAudio.setState({ transmit: "press", talkKey: "KeyV" });
  useRoomCall.setState({ call: inCall });
  render(
    <>
      <DeviceRuntime />
      <input />
    </>,
  );
  await act(async () => {
    send(true);
  });
  expect(useTalkKey.getState().pressed).toBe(true);
  const field = screen.getByRole("textbox");
  field.focus();
  expect(useTalkKey.getState().pressed).toBe(false);
  field.blur();
  send(true);
  expect(useTalkKey.getState().pressed).toBe(false);
  send(false);
  send(true);
  expect(useTalkKey.getState().pressed).toBe(true);
  act(() => useRoomCall.setState({ call: { ...inCall, micOn: false } }));
  expect(watchKey).toHaveBeenLastCalledWith(null);
  send(true);
  expect(useTalkKey.getState().pressed).toBe(false);
});
