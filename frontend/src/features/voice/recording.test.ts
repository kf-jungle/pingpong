import { expect, it } from "vitest";
import { trimRecording } from "./recording";

const frame = 320;
const second = 16000;

it("한 문장을 쉬지 않고 읽어도 분할하거나 무음을 추가하지 않는다", () => {
  const samples = new Float32Array(second * 3).fill(0.1);
  expect(trimRecording(samples)).toEqual(samples);
});

it("앞뒤의 긴 침묵만 300ms씩 남기고 문장 안의 쉼과 말소리는 그대로 둔다", () => {
  const samples = new Float32Array(second * 12);
  samples.fill(0.1, second, second * 2);
  samples.fill(-0.2, second * 3, second * 4);
  const margin = 15 * frame;
  expect(trimRecording(samples)).toEqual(
    samples.slice(second - margin, second * 4 + margin),
  );
});

it("2초 미만의 녹음은 전송 전에 거절한다", () => {
  const samples = new Float32Array(2 * second - 1).fill(0.1);
  expect(() => trimRecording(samples)).toThrow("TOO_SHORT");
});

it("서버와 같은 PCM16 경계로 20ms 구간 25개를 검사한다", () => {
  const samples = new Float32Array(second * 2);
  expect(() => trimRecording(samples)).toThrow("NO_INPUT");
  samples.fill(412 / 32767);
  expect(() => trimRecording(samples)).toThrow("NO_INPUT");
  samples.fill(413 / 32767, 0, 24 * frame);
  expect(() => trimRecording(samples)).toThrow("NO_INPUT");
  samples.fill(-413 / 32767, 30 * frame, 31 * frame);
  expect(trimRecording(samples)).toHaveLength(second * 2);
});

it.each([0, 175])(
  "말소리가 %i번째 프레임부터 시작해도 원본에서 최소 2초를 보존한다",
  (start) => {
    const samples = new Float32Array(second * 4 + 67);
    samples.fill(0.25, start * frame, (start + 25) * frame);
    const clip = trimRecording(samples);
    expect(clip.length).toBeGreaterThanOrEqual(second * 2);
    expect(clip.filter((value) => value === 0.25)).toHaveLength(frame * 25);
  },
);
