import { expect, it } from "vitest";
import { frameSamples } from "./speechSelection";
import { SpeechTimer } from "./speechTimer";

const silence = new Float32Array(frameSamples);
function tone(hz: number, level = 0.12) {
  return Float32Array.from(
    { length: frameSamples },
    (_, i) => level * Math.sin((i * 2 * Math.PI * hz) / 16000),
  );
}
const voice = tone(220);

function run(timer: SpeechTimer, frame: Float32Array, count: number) {
  let result = timer.push(frame);
  for (let i = 1; i < count; i++) {
    expect(result.done).toBe(false);
    result = timer.push(frame);
  }
  return result;
}

it("앞뒤 무음, 낮은 잡음, 너무 작은 소리, 찢어진 신호로는 녹음을 자동 종료하지 않는다", () => {
  const timer = new SpeechTimer();
  for (const frame of [silence, tone(55), tone(200, 0.001), tone(320, 1.2)]) {
    expect(run(timer, frame, 150)).toMatchObject({ spokenMs: 0, done: false });
  }
});

it("중간에 쉬어도 실제로 말한 시간이 5초가 되면 종료한다", () => {
  const timer = new SpeechTimer();
  run(timer, voice, 65);
  expect(run(timer, silence, 35)).toEqual({
    spokenMs: 2600,
    paused: true,
    done: false,
  });
  expect(run(timer, tone(530), 60)).toMatchObject({
    spokenMs: 5000,
    done: true,
  });
});

it("4초를 말한 뒤 짧은 쉼은 기다리고 말이 끝나면 5초 전에도 종료한다", () => {
  const timer = new SpeechTimer();
  run(timer, voice, 100);
  expect(run(timer, silence, 11)).toMatchObject({
    spokenMs: 4000,
    done: false,
  });
  expect(timer.push(silence)).toMatchObject({ spokenMs: 4000, done: true });
});

it("다시 말하기 시작하면 쉼을 새로 센다", () => {
  const timer = new SpeechTimer();
  run(timer, voice, 105);
  run(timer, silence, 10);
  run(timer, voice, 2);
  expect(run(timer, silence, 11).done).toBe(false);
  expect(timer.push(silence).done).toBe(true);
});
