import { expect, it } from "vitest";
import { splitRecording } from "./recording";

// 16kHz 모노 PCM을 20ms 프레임 단위로 만든다.
function recording(...frames: number[]) {
  const samples = new Float32Array(frames.reduce((a, b) => a + b, 0) * 320);
  let offset = 0;
  frames.forEach((length, i) => {
    const end = offset + length * 320;
    if (i % 2) samples.fill(i / 10, offset, end);
    offset = end;
  });
  return samples;
}

it("앞뒤 무음과 짧은 단어 사이 쉼을 제외하고 긴 두 쉼에서 순서대로 나눈다", () => {
  const samples = recording(40, 25, 5, 20, 20, 35, 30, 30, 50);
  const clips = splitRecording(samples);
  expect(clips.map((clip) => clip.length)).toEqual([24000, 19200, 19200]);
  const trimmed = samples.slice(25 * 320, -35 * 320);
  const joined = new Float32Array(trimmed.length);
  let offset = 0;
  for (const clip of clips) {
    joined.set(clip, offset);
    offset += clip.length;
  }
  expect(joined.every((value, i) => value === trimmed[i])).toBe(true);
});

it("세 구간이 각각 최소·최대 표본 수에 걸쳐 있어도 허용한다", () => {
  const clips = splitRecording(recording(0, 15, 20, 630, 20, 15));
  expect(clips.map((clip) => clip.length)).toEqual([8000, 208000, 8000]);
});

it("무음이면 입력이 없다고 알린다", () => {
  expect(() => splitRecording(recording(150))).toThrow("NO_INPUT");
});

it.each([
  ["쉬지 않고 읽음", [40, 120, 40]],
  ["한 번만 쉬어 읽음", [0, 50, 25, 50]],
  ["첫 구간이 너무 짧음", [0, 14, 20, 50, 20, 50]],
  ["중간 구간이 너무 김", [0, 30, 20, 631, 20, 30]],
] as const)("%s 조건에서 임의로 세 구간을 만들지 않는다", (_, frames) => {
  expect(() => splitRecording(recording(...frames))).toThrow("NO_PAUSES");
});

it("세 문장을 읽고 18초 자동 종료까지 기다려도 끝 무음을 정리한다", () => {
  const clips = splitRecording(recording(0, 75, 25, 75, 25, 75, 625));
  expect(clips.map((clip) => clip.length)).toEqual([27840, 32000, 32960]);
  for (const clip of clips) {
    expect(clip.length).toBeGreaterThanOrEqual(24000);
    expect(clip.length).toBeLessThanOrEqual(208000);
    expect(clip.filter((sample) => sample !== 0)).toHaveLength(24000);
  }
});
