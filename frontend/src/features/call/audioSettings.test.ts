import { afterEach, expect, test, vi } from "vitest";
import type { Room } from "livekit-client";
import {
  bindAudio,
  selectDevice,
  restore,
  useAudio,
  level,
  aboveThreshold,
  rms,
} from "./audioSettings";
afterEach(() => {
  localStorage.clear();
  useAudio.setState({ ...restore(null), notice: "" });
});
test("기기별 설정만 복원하고 손상된 음량은 버린다", async () => {
  await selectDevice("input", "headset");
  level("listen", 40);
  expect(restore(localStorage.getItem("pingpong.audio.v1"))).toMatchObject({
    input: "headset",
    listen: 40,
  });
  expect(restore("{")).toEqual(restore(null));
  expect(restore(JSON.stringify({ ...restore(null), send: 101 }))).toEqual(
    restore(null),
  );
});
test("장치 전환은 기존 트랙을 사용하고 실패하면 이전 설정을 남긴다", async () => {
  const switchActiveDevice = vi
    .fn()
    .mockResolvedValueOnce(true)
    .mockRejectedValueOnce(Error());
  const refresh = vi.fn();
  const end = bindAudio({ switchActiveDevice } as unknown as Room, refresh);
  try {
    await selectDevice("input", "one");
    await selectDevice("input", "gone");
    expect(switchActiveDevice).toHaveBeenCalledWith("audioinput", "one", true);
    expect(useAudio.getState().input).toBe("one");
    expect(useAudio.getState().notice).toContain("권한");
    level("listen", 0);
    expect(refresh).toHaveBeenCalledTimes(1);
  } finally {
    end();
  }
});
test("입력 기준과 실제 신호 크기를 비교한다", () => {
  const energy = rms(new Float32Array([0.01, -0.01]));
  expect(aboveThreshold(energy, 0)).toBe(true);
  expect(aboveThreshold(energy, 90)).toBe(false);
  expect(aboveThreshold(0.7, 90)).toBe(true);
});
