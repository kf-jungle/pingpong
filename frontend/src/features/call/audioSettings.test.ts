import { afterEach, expect, test, vi } from "vitest";
import type { Room } from "livekit-client";
import {
  bindAudio,
  microphone,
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

test("퇴장한 방에서 늦게 끝난 전환이 새 방의 설정을 덮어쓰지 않는다", async () => {
  let finish!: (ok: boolean) => void;
  const old = bindAudio(
    {
      switchActiveDevice: () =>
        new Promise<boolean>((resolve) => {
          finish = resolve;
        }),
    } as unknown as Room,
    vi.fn(),
  );
  const pending = selectDevice("input", "stale");
  old();
  const next = bindAudio(
    { switchActiveDevice: async () => true } as unknown as Room,
    vi.fn(),
  );
  try {
    await selectDevice("input", "new");
    finish(true);
    await pending;
    expect(useAudio.getState().input).toBe("new");
  } finally {
    next();
  }
});

test("저장된 장치 대신 다른 마이크가 열리면 송출하지 않고 반환한다", async () => {
  await selectDevice("input", "headset");
  const track = {
    kind: "audio",
    mediaStreamTrack: { getSettings: () => ({ deviceId: "built-in" }) },
    stop: vi.fn(),
    setProcessor: vi.fn(),
  };
  const localParticipant = {
    getTrackPublication: () => undefined,
    createTracks: async () => [track],
    publishTrack: vi.fn(),
  };
  const room = { localParticipant } as unknown as Room;
  const end = bindAudio(room, vi.fn());
  try {
    await expect(microphone(room, true)).rejects.toThrow(
      "input device changed",
    );
    expect(track.stop).toHaveBeenCalledOnce();
    expect(localParticipant.publishTrack).not.toHaveBeenCalled();
    expect(useAudio.getState().notice).toContain("다시 선택");
  } finally {
    end();
  }
});
