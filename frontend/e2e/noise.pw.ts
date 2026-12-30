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

test.use({
  launchOptions: {
    args: [
      "--use-fake-device-for-media-stream",
      "--use-fake-ui-for-media-stream",
    ],
  },
});
test("입장 전 보정 상태 확인과 음량 변경, 중지와 설정 복원", async ({
  page,
}) => {
  await page.route("**/api/v1/invites/test-link", (route) =>
    route.fulfill({
      json: {
        name: "연습 파티",
        game: "pubg",
        map: null,
        langs: ["ko"],
        participants: 1,
        capacity: 2,
      },
    }),
  );
  await page.route("**/api/v1/room-sessions/current", (route) =>
    route.fulfill({ json: { state: "none" } }),
  );
  await page.goto("/i/test-link");
  const open = page.getByRole("button", { name: "오디오 설정" });
  await open.click();
  const toggle = page.getByRole("checkbox", { name: "자동 소음 보정" });
  await expect(toggle).toBeChecked();
  await page.getByRole("button", { name: "마이크 테스트" }).click();
  await expect(page.getByText(/기기 소음 억제/)).toBeVisible();
  const meter = page.getByLabel("입력 레벨");
  const value = () => meter.evaluate((el) => (el as HTMLMeterElement).value);
  await expect.poll(value).toBeGreaterThan(0);
  await toggle.uncheck();
  await page.getByRole("slider", { name: "입력 음량" }).press("Home");
  await expect.poll(value).toBe(0);
  await page.getByRole("slider", { name: "입력 음량" }).press("End");
  await expect.poll(value).toBeGreaterThan(0);
  await page.getByRole("button", { name: "테스트 중지" }).click();
  await expect.poll(value).toBe(0);
  await page.reload();
  await open.click();
  await expect(toggle).not.toBeChecked();
});

test("LiveKit 마이크 교체 후 보정을 유지하고 이전 트랙과 종료 트랙을 해제한다", async ({
  page,
}) => {
  await page.goto("/");
  const result = await page.evaluate(async () => {
    const path = "/e2e/noiseRoom.ts";
    return (await import(path)).checkMicrophone();
  });
  expect(result).toEqual({
    count: 1,
    attached: true,
    restarted: true,
    oldState: "ended",
    newState: "ended",
  });
});
