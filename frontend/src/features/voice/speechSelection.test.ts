import { expect, it } from "vitest";
import { frameSamples, SpeechSelection } from "./speechSelection";
import { encodeWav } from "./recording";

function signal(index: number, hz = 190, level = 0.1 + (index % 5) * 0.025) {
  return Float32Array.from(
    { length: frameSamples },
    (_, n) =>
      level * Math.cos(((index * frameSamples + n) * 2 * Math.PI * hz) / 16000),
  );
}

it.each([75, 130, 265, 440, 530, 640])(
  "높이 %i Hz의 말소리는 3초만 남기고 이어진 구간을 자르지 않는다",
  (hz) => {
    const selection = new SpeechSelection();
    for (let i = 0; i < 82; i++)
      expect(selection.push(signal(i, hz), false)).toBeNull();
    const clip = selection.push(signal(82, hz), false)!;
    expect(clip).toHaveLength(48000);
    expect(encodeWav(clip).size).toBe(96044);
    expect(selection.seconds).toBe(3);
    expect(clip[0]).toBeCloseTo(0);
    expect(clip[clip.length - 1]).toBeCloseTo(0);
    for (let i = 10; i < 75; i += 10) {
      expect(clip[frameSamples * i]).toBeCloseTo(signal(i, hz)[0], 6);
      expect(clip[frameSamples * i - 1]).toBeCloseTo(
        signal(i - 1, hz)[frameSamples - 1],
        6,
      );
    }
    expect(selection.push(signal(83, hz), false)).toBeNull();
    selection.clear();
    expect(selection.seconds).toBe(0);
    expect(clip.every((value) => value === 0)).toBe(true);
  },
);

it("상대 발화·통역·음소거 중과 앞뒤 320ms, 자투리 구간까지 건너뛴다", () => {
  const selection = new SpeechSelection();
  for (let i = 0; i < 23; i++) selection.push(signal(i), false);
  expect(selection.seconds).toBe(0.4);
  for (let i = 0; i < 160; i++) selection.push(signal(i, 520), true);
  for (let i = 0; i < 8; i++) selection.push(signal(i, 530), false);
  for (let i = 0; i < 72; i++)
    expect(selection.push(signal(i, 250), false)).toBeNull();
  const clip = selection.push(signal(72, 250), false)!;
  expect(clip[6399]).toBeCloseTo(0);
  expect(clip[6400]).toBeCloseTo(0);
  expect(clip[6400 + 80]).toBeCloseTo(signal(0, 250)[80]);
  expect(selection.seconds).toBe(3);
});

it("무음·클리핑·전기 잡음·일정한 시험음·백색 잡음·키보드 충격은 모으지 않는다", () => {
  let seed = 14;
  function noise() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32 - 0.5;
  }
  const selection = new SpeechSelection();
  for (const sound of [
    () => new Float32Array(640),
    () => new Float32Array(640).fill(0.2),
    (i: number) => signal(i, 160, 0.003),
    (i: number) => signal(i, 50),
    (i: number) => signal(i, 60),
    (i: number) => signal(i, 900),
    (i: number) => signal(i, 300, 0.3),
    (i: number) => signal(i, 260, 1.1 + (i % 4) / 10),
    () => Float32Array.from({ length: 640 }, noise),
    () => Float32Array.from({ length: 640 }, (_, n) => (n === 456 ? 0.8 : 0)),
    () => new Float32Array(640).fill(NaN),
    () => new Float32Array(128),
  ]) {
    selection.clear();
    for (let i = 0; i < 78; i++) selection.push(sound(i), false);
    expect(selection.seconds).toBe(0);
  }
});

it("중간에 겹치지 않아도 말이 부족한 블록이나 잡음이 큰 블록은 버린다", () => {
  const selection = new SpeechSelection();
  for (let i = 0; i < 108; i++) {
    const part = signal(i);
    if (i % 10 >= 6) part.fill(0);
    selection.push(part, false);
  }
  expect(selection.seconds).toBe(0);
  selection.clear();
  for (let i = 0; i < 108; i++) {
    const part = signal(i);
    if (i % 10 === 3) part.fill(-1, 10, 21);
    selection.push(part, false);
  }
  expect(selection.seconds).toBe(0);
});

it("2.8초 뒤 마지막 200ms도 검사하고 무음이 많은 구간은 제외한다", () => {
  const selection = new SpeechSelection();
  for (let i = 0; i < 70; i++) selection.push(signal(i), false);
  // 5개 중 3개만 음량 기준을 넘은 구간은 버리고 다음 5개를 기다린다.
  for (let i = 70; i < 75; i++)
    selection.push(i < 73 ? signal(i) : new Float32Array(frameSamples), false);
  for (let i = 75; i < 87; i++)
    expect(selection.push(signal(i), false)).toBeNull();
  expect(selection.seconds).toBe(2.8);
  const clip = selection.push(signal(87), false)!;
  expect(clip).toHaveLength(48000);
  expect(selection.seconds).toBe(3);
  const boundary = 70 * frameSamples;
  expect(clip[boundary - 1]).toBeCloseTo(0);
  expect(clip[boundary]).toBeCloseTo(0);
  expect(clip[boundary + 80]).toBeCloseTo(signal(75)[80]);
});
