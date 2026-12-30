import { expect, test } from "@playwright/test";

test("배경음과 타건음을 줄이고 짧은 지시의 시작과 마이크 음량을 유지한다", async ({
  page,
}) => {
  await page.goto("/");
  const values = await page.evaluate(async () => {
    const path = "/src/features/call/audioSettings.ts";
    const { connectInput, useAudio } = await import(path);
    const results = [];
    for (const background of [0.008, 0.0001]) {
      for (const autoNoise of [false, true]) {
        const ctx = new OfflineAudioContext(1, 96000, 48000);
        const src = ctx.createBufferSource();
        src.buffer = ctx.createBuffer(1, 96000, 48000);
        const data = src.buffer.getChannelData(0);
        data.fill(background);
        data.fill(0.1, 57600, 57840);
        // 10ms 프레임 경계에 걸친 5ms 충격과 짧은 발화 뒤의 약한 말끝
        data.fill(0.1, 63360 + 384, 63360 + 624);
        data.fill(0.06, 72000, 74400);
        data.fill(0.014, 74400, 89760);

        useAudio.setState({ autoNoise, send: 50 });
        const release = await connectInput(ctx, src, ctx.destination);
        src.start();
        const output = (await ctx.startRendering()).getChannelData(0);
        const delay = autoNoise ? 1440 : 0;
        results.push(
          [54000, 57600, 72000, 63750, 87000].map((i) => output[i + delay]),
        );
        release();
      }
    }
    return results;
  });
  expect(values[0][0]).toBeCloseTo(0.004, 5);
  expect(values[1][0]).toBeCloseTo(0.00048, 5);
  expect(values[1][1]).toBeCloseTo(0.006, 5);
  expect(values[0][2]).toBeCloseTo(0.03, 5);
  expect(values[1][2]).toBeCloseTo(0.03, 5);
  expect(values[3][0]).toBeCloseTo(values[2][0] * 0.12, 6);
  expect(values[3][2]).toBeCloseTo(values[2][2], 5);

  expect(values[1][3]).toBeCloseTo(0.006, 5);
  expect(values[1][4]).toBeCloseTo(0.007, 5);
});

test.use({
  launchOptions: {
    args: [
      "--use-fake-device-for-media-stream",
      "--use-fake-ui-for-media-stream",
    ],
  },
});
test("입장 화면에 별도 설정 버튼 없이 마이크와 스피커 설정에서 보정과 음량을 바꾸고 복원한다", async ({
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
  await expect(page.getByLabel("닉네임")).toBeVisible();
  await expect(page.getByRole("button", { name: "오디오 설정" })).toHaveCount(
    0,
  );
  await page.goto("/screens/set-voice");
  const toggle = page.getByRole("switch", { name: "잡음 제거" });
  await expect(toggle).toBeChecked();
  const auto = page.getByRole("switch", { name: "자동 입력 감도" });
  const slider = page.getByRole("slider", { name: "입력 감도" });
  await expect(auto).toBeChecked();
  await expect(slider).toHaveCount(0);
  await page.getByRole("button", { name: "마이크 테스트" }).click();
  await expect(page.getByText(/기기 소음 억제/)).toBeVisible();
  const meter = page.getByLabel("입력 크기");
  const value = () =>
    meter.evaluate((el) => Number(el.getAttribute("aria-valuenow")));
  await expect.poll(value, { intervals: [50, 100] }).toBeGreaterThan(0);
  await expect(page.getByText(/자동 입력 기준/)).toBeVisible();
  await toggle.click();
  await expect(page.getByText("기기 소음 억제 · 꺼짐")).toBeVisible();
  await toggle.click();
  await expect(page.getByText("기기 소음 억제 · 적용 중")).toBeVisible();
  await toggle.click();
  await expect(page.getByText("기기 소음 억제 · 꺼짐")).toBeVisible();
  await expect(auto).toBeChecked();
  await auto.click();
  await slider.press("End");
  await auto.click();
  await expect(slider).toHaveCount(0);
  await expect(page.getByText(/자동 입력 기준/)).toBeVisible();
  await page.getByRole("slider", { name: "마이크 음량" }).press("Home");
  await expect.poll(value, { intervals: [50, 100] }).toBe(0);
  await page.getByRole("slider", { name: "마이크 음량" }).press("End");
  await expect.poll(value, { intervals: [50, 100] }).toBeGreaterThan(0);
  await page.getByRole("button", { name: "테스트 중지" }).click();
  await expect.poll(value, { intervals: [50, 100] }).toBe(0);
  await page.reload();
  await expect(toggle).toBeVisible();
  await expect(toggle).not.toBeChecked();
  await expect(auto).toBeChecked();
  await auto.click();
  await expect(slider).toHaveValue("100");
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
    before: true,
    during: false,
    after: true,
    count: 1,
    attached: true,
    restarted: true,
    oldState: "ended",
    newState: "ended",
  });
});

test("출력 변경을 지원하지 않으면 시스템 설정을 안내하고 마이크 시작 실패를 표시한다", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "AudioContext", {
      value: class {
        constructor() {
          throw new Error("unavailable");
        }
      },
    });
  });
  await page.goto("/screens/set-voice");
  await expect(page.getByLabel("스피커 또는 헤드셋")).toBeDisabled();
  await expect(
    page.getByText("스피커는 시스템 소리 설정에서 선택해 주세요."),
  ).toBeVisible({ timeout: 2000 });
  await page.getByRole("button", { name: "마이크 테스트" }).click();
  await expect(page.getByText(/오디오를 시작하지 못했어요/)).toBeVisible();
});

test("권한 거부와 장치 변경 후 테스트를 종료하고 통화 음량을 복원한다", async ({
  page,
}) => {
  await page.goto("/screens/set-voice");
  const callVolume = () =>
    page.evaluate(async () => {
      const path = "/src/features/call/audioSettings.ts";
      const audio = await import(path);
      return audio.callVolume();
    });
  const start = page.getByRole("button", { name: "마이크 테스트" });
  await page.evaluate(() => {
    const devices = navigator.mediaDevices;
    const capture = devices.getUserMedia.bind(devices);
    devices.getUserMedia = async () => {
      devices.getUserMedia = capture;
      throw new DOMException("denied", "NotAllowedError");
    };
  });
  await start.click();
  await expect(page.getByText(/접근 권한을 확인/)).toBeVisible();
  expect(await callVolume()).toBe(1);
  await start.click();
  await expect(page.getByText(/자동 입력 기준/)).toBeVisible();
  expect(await callVolume()).toBe(0);
  await page.evaluate(() => {
    navigator.mediaDevices.dispatchEvent(new Event("devicechange"));
  });
  await page.waitForFunction(
    async () => (await navigator.mediaDevices.enumerateDevices()).length > 0,
  );
  await expect(page.getByRole("button", { name: "테스트 중지" })).toBeVisible();
  expect(await callVolume()).toBe(0);
  await page.evaluate(() => {
    const devices = navigator.mediaDevices;
    const list = devices.enumerateDevices.bind(devices);
    devices.enumerateDevices = async () =>
      (await list()).filter((d) => d.kind !== "audioinput");
    devices.dispatchEvent(new Event("devicechange"));
  });
  await expect(page.getByText(/테스트 장치 연결이 끊겨/)).toBeVisible();
  expect(await callVolume()).toBe(0);
  await page.getByRole("button", { name: "테스트 종료" }).click();
  await expect(start).toBeEnabled();
  expect(await callVolume()).toBe(1);
});

test("마이크 전환 실패 후 신호를 복구하고 이전 장치까지 실패하면 마이크를 끈다", async ({
  page,
}) => {
  await page.goto("/");
  const result = await page.evaluate(async () => {
    const path = "/e2e/noiseRoom.ts";
    return (await import(path)).checkDeviceRecovery();
  });
  expect(result.applied).toEqual([false, true]);
  expect(result.restored).toEqual(
    Array(3).fill({ attempts: 2, signal: true, enabled: true }),
  );
  expect(result.enabled).toBe(false);
  expect(result.resumed).toBe(true);
  expect(result.notice).toContain("마이크를 껐어요");
});
