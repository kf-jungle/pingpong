import { expect, test } from "@playwright/test";

test("배경음과 타건음을 줄이고 짧은 지시의 시작과 입력 음량을 유지한다", async ({
  page,
}) => {
  await page.goto("/");
  const values = await page.evaluate(async () => {
    const path = "/src/features/call/audioSettings.ts";
    const { connectInput, useAudio } = await import(path);
    const results = [];
    for (const autoNoise of [false, true]) {
      const ctx = new OfflineAudioContext(1, 96000, 48000);
      const src = ctx.createBufferSource();
      src.buffer = ctx.createBuffer(1, 96000, 48000);
      const data = src.buffer.getChannelData(0);
      data.fill(0.008);
      data.fill(0.1, 57600, 57840);
      data.fill(0.06, 72000, 74400);
      useAudio.setState({ autoNoise, send: 50 });
      const release = await connectInput(ctx, src, ctx.destination);
      src.start();
      const output = (await ctx.startRendering()).getChannelData(0);
      const delay = autoNoise ? 1440 : 0;
      results.push([54000, 57600, 72000].map((i) => output[i + delay]));
      release();
    }
    return results;
  });
  expect(values[0][0]).toBeCloseTo(0.004, 5);
  expect(values[1][0]).toBeCloseTo(0.00048, 5);
  expect(values[1][1]).toBeCloseTo(0.006, 5);
  expect(values[0][2]).toBeCloseTo(0.03, 5);
  expect(values[1][2]).toBeCloseTo(0.03, 5);
});
