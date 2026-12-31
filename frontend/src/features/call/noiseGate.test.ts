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
  expect(gate.next(0.04, 0.05, false)).toBe(0);
  expect(gate.next(0.06, 0.05, false)).toBe(1);
  for (let i = 0; i < 15; i++) expect(gate.next(0, 0.05, false)).toBe(1);
  for (let i = 0; i < 5; i++) gate.next(0, 0.05, false);
  expect(gate.next(0, 0.05, false)).toBe(0);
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

function quietRoom() {
  const gate = new NoiseGate();
  for (let i = 0; i < 100; i++) gate.next(0.002, 0, true);
  return gate;
}

test("자동 모드는 저장된 수동 기준을 무시하고 약해진 말끝만 유지한다", () => {
  const gate = quietRoom();
  expect(gate.next(0.0036, 0.3, true)).toBe(0.12);
  gate.next(0.06, 0.3, true);
  expect(gate.next(0.06, 0.3, true)).toBe(1);
  for (let i = 0; i < 32; i++) expect(gate.next(0.0036, 0.3, true)).toBe(1);
  for (let i = 0; i < 18; i++) gate.next(0.002, 0.3, true);
  expect(gate.next(0.0036, 0.3, true)).toBe(0.12);
});

test("프레임 경계의 짧은 충격과 급격히 작아지는 잔향으로 열리지 않는다", () => {
  const gate = quietRoom();
  gate.next(0.06, 0, true);
  expect(gate.next(0.06, 0, true, 0.002)).toBe(0.12);
  expect(gate.next(0.01, 0, true)).toBe(0.12);
});

test("긴 발화 중에는 기준 상승을 제한하고 지속적인 큰 팬 소리는 다시 줄인다", () => {
  const gate = quietRoom();
  const initial = gate.threshold;
  for (let i = 0; i < 160; i++) gate.next(i % 2 ? 0.012 : 0.022, 0, true);
  expect(gate.threshold).toBe(initial);
  for (let i = 0; i < 150; i++) gate.next(0.02, 0, true);
  expect(gate.next(0.02, 0, true)).toBe(0.12);
});

test("변동하는 소음에도 보호가 영구적으로 유지되지 않는다", () => {
  const gate = quietRoom();
  for (let i = 0; i < 1000; i++) gate.next(i % 2 ? 0.012 : 0.022, 0, true);
  expect(gate.threshold).toBeCloseTo(0.025, 5);
  expect(gate.next(0.012, 0, true)).toBe(0.12);
});

test("예전 복합 설정은 수동 차단 기준을 보존하고 전환 후에는 자동 선택을 유지한다", () => {
  const old = {
    input: "",
    output: "",
    threshold: 60,
    autoNoise: true,
    send: 100,
    listen: 100,
  };
  expect(restore(JSON.stringify(old))).toMatchObject({
    autoNoise: false,
    threshold: 60,
    suppression: true,
  });
  expect(restore(JSON.stringify({ ...old, suppression: false }))).toMatchObject(
    { autoNoise: true, threshold: 60, suppression: false },
  );
});
