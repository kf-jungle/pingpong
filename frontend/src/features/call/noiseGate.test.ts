import { expect, test, vi } from "vitest";
import { NoiseGate } from "./noiseGate";
import { connectInput, restore, useAudio, setAutoNoise } from "./audioSettings";

test("새 기기는 자동으로 보정하고 기존 수동 설정과 끄기 선택은 유지한다", () => {
  expect(restore(null).autoNoise).toBe(true);
  const old = JSON.stringify({
    input: "mic",
    output: "",
    threshold: 45,
    send: 50,
    listen: 70,
  });
  expect(restore(old)).toMatchObject({
    input: "mic",
    threshold: 45,
    autoNoise: false,
  });
  setAutoNoise(true);
  expect(restore(localStorage.getItem("pingpong.audio.v1")).autoNoise).toBe(
    true,
  );
  setAutoNoise(false);
  expect(restore(localStorage.getItem("pingpong.audio.v1")).autoNoise).toBe(
    false,
  );
});
test("배경이 커지거나 다시 조용해지면 같은 크기의 신호 판정이 바뀐다", () => {
  const gate = new NoiseGate();
  for (const background of [0.002, 0.008, 0.002]) {
    for (let i = 0; i < 150; i++) gate.next(background, 0, true);
    gate.next(0.012, 0, true);
    expect(gate.next(0.012, 0, true)).toBe(background === 0.008 ? 0.12 : 1);
  }
});
test("수동 기준을 존중하며 말 사이의 짧은 공백을 유지한다", () => {
  const gate = new NoiseGate();
  expect(gate.next(0.04, 0.05, true)).toBe(0);
  expect(gate.next(0.06, 0.05, true)).toBe(1);
  for (let i = 0; i < 15; i++) expect(gate.next(0, 0.05, true)).toBe(1);
  for (let i = 0; i < 5; i++) gate.next(0, 0.05, true);
  expect(gate.next(0, 0.05, true)).toBe(0);
});
test("모듈 로드 실패 시 수동 입력으로 복구하고 해제 후 다시 시도한다", async () => {
  vi.useFakeTimers();
  try {
    const addModule = vi.fn().mockRejectedValue(Error());
    const setTargetAtTime = vi.fn();
    const node = {
      connect: vi.fn().mockReturnThis(),
      disconnect: vi.fn(),
      gain: { setTargetAtTime },
      getFloatTimeDomainData: vi.fn(),
    };
    const ctx = {
      audioWorklet: { addModule },
      createGain: () => node,
      createAnalyser: () => node,
      currentTime: 1,
    };
    const source = node as unknown as AudioNode;
    for (let i = 0; i < 2; i++) {
      const release = await connectInput(
        ctx as unknown as AudioContext,
        source,
        source,
      );
      expect(setTargetAtTime).toHaveBeenCalledWith(1, 1, 0.005);
      expect(useAudio.getState().notice).toContain("수동 입력 기준");
      release();
      expect(vi.getTimerCount()).toBe(0);
    }
    expect(addModule).toHaveBeenCalledTimes(2);
  } finally {
    vi.useRealTimers();
  }
});
