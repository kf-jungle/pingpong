import detail from "../../contracts/room/detail.response.json" with { type: "json" };
import preference from "../../contracts/voice/account-profile.request.json" with { type: "json" };
import profile from "../../contracts/voice/account-profile.response.json" with { type: "json" };
import preview from "../../contracts/voice/preview.request.json" with { type: "json" };
import { test, expect, type Page } from "@playwright/test";

test.use({
  launchOptions: {
    args: [
      "--use-fake-device-for-media-stream",
      "--use-fake-ui-for-media-stream",
    ],
  },
});
test.beforeEach(async ({ page }) => {
  if (!process.env.PP22_TEST_API)
    await page.route("**/api/v1/voice-profile", (route) =>
      route.fulfill({ json: { user_id: null, voice_sample_id: null } }),
    );
});

test("다른 기기에서도 회원 목소리를 복원하고 계정에서 삭제한다", async ({
  page,
}) => {
  let saved: string | null = "vs_account";
  await page.route("**/api/v1/voice-profile", (route) =>
    route.fulfill({ json: { user_id: "u_a", voice_sample_id: saved } }),
  );
  await page.route("**/api/v1/voice-samples/vs_account", (route) => {
    expect(route.request().method()).toBe("DELETE");
    saved = null;
    return route.fulfill({ status: 204 });
  });
  await page.goto("/screens/voice-enroll");
  await expect(page.getByText("목소리 등록 완료")).toBeVisible();
  await expect(page.getByText(/원본 녹음은 삭제했어요/)).toBeVisible();
  await expect(page.getByText(/1시간/)).toHaveCount(0);
  expect(
    await page.evaluate(() => sessionStorage.getItem("pingpong.voiceUpload")),
  ).toBeNull();
  await page.getByRole("button", { name: "목소리 삭제" }).click();
  await expect(
    page.getByRole("dialog", { name: "계정에서 목소리를 삭제할까요?" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "삭제하기" }).click();
  await page.getByRole("button", { name: "목소리 등록", exact: true }).click();
  await expect(
    page.getByText(/통역에 쓸 목소리 특징만 계정에 저장/),
  ).toBeVisible();
  expect(saved).toBeNull();
  await page.reload();
  await expect(
    page.getByText(/통역에 쓸 목소리 특징만 계정에 저장/),
  ).toBeVisible();
});

test("자유 발화 녹음과 재시도, 문구 인식 없이 직접 업로드, 복제와 삭제", async ({
  page,
}) => {
  const backend = process.env.PP22_TEST_API;
  const requests: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/voice-samples")) requests.push(request.url());
  });
  let puts = 0,
    deletes = 0;
  if (backend) {
    await page.route("**/api/v1/voice-samples**", async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      const response = await route.fetch({ url: backend + url.pathname });
      if (req.method() === "DELETE" && response.status() === 204) deletes++;
      await route.fulfill({ response });
    });
    page.on("response", (r) => {
      if (r.request().method() === "PUT" && r.ok()) puts++;
    });
  } else {
    await page.route("**/api/v1/voice-samples", (route) =>
      route.fulfill({
        json: {
          voice_sample_id: "vs_fake",
          upload_url:
            "https://test.s3.ap-northeast-2.amazonaws.com/voice-staging/vs_fake",
          expires_at: new Date(Date.now() + 300000).toISOString(),
        },
      }),
    );
    await page.route(
      "https://test.s3.ap-northeast-2.amazonaws.com/**",
      async (route) => {
        expect(route.request().headers()["content-type"]).toBe("audio/wav");
        expect(route.request().headers()["if-none-match"]).toBe("*");
        expect(
          route.request().postDataBuffer()?.subarray(0, 4).toString(),
        ).toBe("RIFF");
        const uploaded = route.request().postDataBuffer()!;
        expect(uploaded.length).toBeGreaterThanOrEqual(44 + 2 * 32000);
        expect(uploaded.readUInt16LE(22)).toBe(1);
        expect(uploaded.readUInt32LE(24)).toBe(16000);
        expect(uploaded.readUInt16LE(34)).toBe(16);
        expect(uploaded.readUInt32LE(40)).toBe(uploaded.length - 44);
        puts++;
        await route.fulfill({ status: 200 });
      },
    );
    await page.route("**/api/v1/voice-samples/vs_fake", (route) => {
      deletes++;
      return route.fulfill({ status: 204 });
    });
  }
  await page.goto("/screens/voice-enroll");
  const start = page.getByRole("button", {
    name: "동의하고 녹음 시작",
    exact: true,
  });
  const submit = page.getByRole("button", { name: "업로드하고 복제음 만들기" });
  await expect(start).toBeEnabled();
  await expect(page.getByRole("checkbox")).toHaveCount(0);
  await expect(page.getByText(/시험음|스피커 테스트/)).toHaveCount(0);
  await expect(page.getByRole("timer")).toHaveCount(0);
  await expect(start).toHaveAccessibleDescription(
    /자동으로 전송하고 임시 보관/,
  );
  await expect(
    page.getByText("평소처럼 편하게 5초 정도 말해 주세요."),
  ).toBeVisible();
  await expect(
    page.getByText("예시 대신 하고 싶은 말을 하셔도 돼요."),
  ).toBeVisible();
  await expect(submit).toHaveCount(0);
  await page.evaluate(() => {
    const context = new AudioContext();
    let attempt = 0;
    navigator.mediaDevices.getUserMedia = async () => {
      await context.resume();
      const destination = context.createMediaStreamDestination();
      // 첫 시도는 무음이다. 유효한 녹음만 전송해야 한다.
      const tone = context.createOscillator();
      const gain = context.createGain();
      gain.gain.value = ++attempt === 1 ? 0 : 0.2;
      tone.connect(gain).connect(destination);
      Object.assign(window, { sampleFinished: false });
      tone.onended = () => Object.assign(window, { sampleFinished: true });
      tone.start(context.currentTime + 0.1);
      tone.stop(context.currentTime + 2.7);
      return destination.stream;
    };
  });
  async function record(button: typeof start, silent = false) {
    await button.click();
    const stop = page.getByRole("button", { name: "끝내고 등록" });
    await expect(stop).toBeEnabled();
    const meter = page.getByLabel("마이크 입력 레벨");
    await expect(meter).toBeVisible();
    if (!silent) await expect(meter).toHaveAttribute("aria-valuenow", /^[1-9]/);
    await page.waitForFunction(() => Reflect.get(window, "sampleFinished"));
    await expect(page.getByRole("timer", { name: "말한 시간" })).toHaveText(
      silent ? "0.0 / 5초" : /^2\.\d \/ 5초$/,
    );
    await stop.click();
    await expect(submit).toHaveCount(0);
  }
  await record(start, true);
  await expect(page.getByText(/목소리가 잘 들리지 않아요/)).toBeVisible();
  await expect(start).toBeEnabled();
  expect(requests).toHaveLength(0);
  expect(puts).toBe(0);
  const notice = page.getByText(/목소리 복제를 위해 자동으로 전송/);
  const bounds = await notice.evaluate((node) => {
    const panel = node.closest("section")!.getBoundingClientRect();
    const box = node.getBoundingClientRect();
    return box.left >= panel.left && box.right <= panel.right;
  });
  expect(bounds).toBe(true);
  if (process.env.PP22_CAPTURE)
    await page.screenshot({ path: "/tmp/pp22-ui.png" });
  if (!backend)
    await page.route(
      "**/api/v1/voice-samples/vs_fake/preview",
      async (route) => {
        expect(puts).toBe(1);
        expect(route.request().postDataJSON()).toEqual(preview);
        await route.fulfill({
          status: 409,
          json: { code: "VOICE_CLONE_UNAVAILABLE" },
        });
      },
    );
  await record(start);
  if (!backend) {
    await expect(page.getByText("복제 다시 시도")).toBeVisible();
    await expect(page.getByText("목소리 등록 완료")).toHaveCount(0);
    const wav = Buffer.alloc(44 + 4800);
    wav.write("RIFF");
    wav.writeUInt32LE(wav.length - 8, 4);
    wav.write("WAVEfmt ", 8);
    wav.writeUInt32LE(16, 16);
    wav.writeUInt16LE(1, 20);
    wav.writeUInt16LE(1, 22);
    wav.writeUInt32LE(24000, 24);
    wav.writeUInt32LE(48000, 28);
    wav.writeUInt16LE(2, 32);
    wav.writeUInt16LE(16, 34);
    wav.write("data", 36);
    wav.writeUInt32LE(4800, 40);
    await page.route("**/api/v1/voice-samples/vs_fake/preview", (route) =>
      route.fulfill({ contentType: "audio/wav", body: wav }),
    );
    await page.getByText("복제 다시 시도").click();
    await expect(page.getByLabel("복제 목소리 미리 듣기")).toBeVisible();
  }
  await expect(page.getByText("기본 목소리 사용 중")).toHaveCount(0);
  if (!backend) {
    await expect(
      page.getByRole("heading", { name: "목소리 등록 완료" }),
    ).toBeVisible();
    const audio = page.locator("audio");
    await expect(audio).toHaveJSProperty("paused", true);
    await page.getByRole("button", { name: "미리 듣기 음소거" }).click();
    await expect(audio).toHaveJSProperty("muted", true);
    await page.getByRole("button", { name: "음소거 해제" }).click();
    await expect(audio).toHaveJSProperty("muted", false);
    const seek = page.getByRole("slider", { name: "재생 위치" });
    await seek.press("ArrowRight");
    await expect(seek).toHaveValue("0.01");
    await page.getByRole("button", { name: "완료", exact: true }).click();
    await expect(page).toHaveURL(/set-myvoice/);
    await expect(
      page.getByRole("button", { name: "복제음 다시 듣기" }),
    ).toBeVisible();
    expect(requests.filter((url) => url.endsWith("/preview"))).toHaveLength(2);
  }
  expect(puts).toBe(1);
  expect(requests.filter((url) => url.endsWith("/recognize"))).toHaveLength(0);
  if (backend)
    await expect
      .poll(() => requests.some((url) => url.endsWith("/preview")))
      .toBe(true);
  await page.reload();
  if (!backend)
    await expect(
      page.getByRole("button", { name: "복제음 다시 듣기" }),
    ).toBeVisible();
  await page.getByText("샘플 삭제").click();
  await page.getByText("삭제하기").click();
  await expect(
    page.getByRole("button", { name: "목소리 등록", exact: true }),
  ).toBeVisible();
  expect(deletes).toBe(1);
});

async function installSpeechMic(page: Page) {
  await page.evaluate(() => {
    const context = new AudioContext();
    navigator.mediaDevices.getUserMedia = async () => {
      await context.resume();
      const destination = context.createMediaStreamDestination();
      const tone = context.createOscillator();
      const gain = context.createGain();
      gain.gain.value = 0.15;
      tone.frequency.value = 230;
      tone.connect(gain).connect(destination);
      tone.start(context.currentTime + 1.5);
      tone.stop(context.currentTime + 8);
      Object.assign(window, {
        autoTrack: destination.stream.getAudioTracks()[0],
      });
      return destination.stream;
    };
  });
}

test("회원은 예시 변경 후 동의하고 충분히 말하면 한 번만 전송하고 실패 시 재시도할 수 있다", async ({
  page,
}) => {
  await page.route("**/api/v1/voice-profile", (route) =>
    route.fulfill({ json: { user_id: "u_a", voice_sample_id: null } }),
  );
  const requests: string[] = [];
  await page.route("**/api/v1/voice-samples", (route) => {
    requests.push(route.request().postDataJSON().save_to_account_id);
    return route.fulfill({
      status: 409,
      json: { code: "VOICE_CLONE_UNAVAILABLE" },
    });
  });
  await page.goto("/screens/voice-enroll");
  await installSpeechMic(page);
  const first = page.getByText(
    "“제 목소리 잘 들리세요? 저는 이제 준비됐어요.”",
    { exact: true },
  );
  const next = page.getByRole("button", { name: "다른 문장 보기" });
  await expect(first).toBeVisible();
  await next.focus();
  await next.press("Enter");
  await expect(next).toBeFocused();
  await expect(first).toHaveCount(0);
  for (let i = 0; i < 4; i++) await next.click();
  await expect(first).toBeVisible();
  expect(await page.evaluate(() => Reflect.has(window, "autoTrack"))).toBe(
    false,
  );
  expect(requests).toHaveLength(0);
  const start = page.getByRole("button", { name: "동의하고 녹음 시작" });
  await expect(start).toHaveAccessibleDescription(
    /자동으로 전송.*계정에 저장.*원본 녹음은 삭제/,
  );
  await start.click();
  const speech = page.getByRole("timer", { name: "말한 시간" });
  await expect(speech).toHaveText("0.0 / 5초");
  await expect(speech).toHaveText(/^1\.\d \/ 5초$/);
  const retry = page.getByRole("button", { name: "다시 전송" });
  await expect(retry).toBeEnabled({ timeout: 7000 });
  expect(
    await page.evaluate(() => Reflect.get(window, "autoTrack").readyState),
  ).toBe("ended");
  await expect(page.getByRole("timer")).toHaveCount(0);
  expect(requests).toEqual(["u_a"]);
  await retry.click();
  await expect(retry).toBeEnabled();
  expect(requests).toEqual(["u_a", "u_a"]);
  await page.getByRole("button", { name: "녹음 삭제" }).click();
  await expect(retry).toHaveCount(0);
  await expect(start).toBeEnabled();
});

test("말소리 분석이 불가능해도 직접 녹음을 끝낼 수 있다", async ({ page }) => {
  await page.route("**/api/v1/voice-samples", (route) => {
    expect(route.request().postDataJSON()).not.toHaveProperty(
      "save_to_account_id",
    );
    return route.fulfill({
      status: 409,
      json: { code: "VOICE_CLONE_UNAVAILABLE" },
    });
  });
  await page.goto("/screens/voice-enroll");
  await page.evaluate(() => {
    Object.defineProperty(window, "AudioWorkletNode", { value: undefined });
  });
  await page
    .getByRole("button", { name: "동의하고 녹음 시작", exact: true })
    .click();
  await expect(page.getByRole("timer", { name: "녹음 시간" })).toHaveText(
    "3 / 12초",
  );
  await page.getByRole("button", { name: "끝내고 등록" }).click();
  await expect(page.getByRole("button", { name: "다시 녹음" })).toBeEnabled();
});

for (const action of ["녹음 취소", "마이크 분리"]) {
  test(action + " 시 전송하지 않고 마이크를 해제한다", async ({ page }) => {
    const requests: string[] = [];
    await page.route("**/api/v1/voice-samples", (route) => {
      requests.push(route.request().method());
      return route.abort();
    });
    await page.goto("/screens/voice-enroll");
    await installSpeechMic(page);
    await page
      .getByRole("button", { name: /녹음 시작/ })
      .first()
      .click();
    await expect(
      page.getByRole("button", { name: "끝내고 등록" }),
    ).toBeVisible();
    await expect(page.getByRole("timer")).toContainText(/^[23]\.\d \/ 5초/, {
      timeout: 6500,
    });
    if (action === "녹음 취소") {
      await page.getByRole("button", { name: "녹음 취소" }).click();
    } else {
      await page.evaluate(() =>
        Reflect.get(window, "autoTrack").dispatchEvent(new Event("ended")),
      );
      await expect(page.getByText(/마이크 연결이 끊겼어요/)).toBeVisible();
    }
    await expect
      .poll(() =>
        page.evaluate(() => Reflect.get(window, "autoTrack").readyState),
      )
      .toBe("ended");
    await expect(page.locator("audio")).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "동의하고 녹음 시작", exact: true }),
    ).toBeEnabled();
    await expect(page.getByText("기본 목소리로 계속")).toBeEnabled();
    expect(requests).toHaveLength(0);
  });
}

test("임시 보관 기한이 끝나면 새로고침 없이 다시 녹음할 수 있다", async ({
  page,
}) => {
  await page.route("**/api/v1/voice-samples/vs_old/availability", (route) =>
    route.fulfill({ status: 422, json: { code: "VOICE_SAMPLE_INVALID" } }),
  );
  await page.clock.install();
  await page.goto("/screens/voice-enroll");
  await page.evaluate(() =>
    sessionStorage.setItem("pingpong.voiceUpload", "vs_old"),
  );
  await page.reload();
  await expect(page.getByText("샘플 삭제")).toBeVisible();
  await expect(
    page.getByText(/통화에 쓰지 않으면 1시간 뒤에 삭제돼요/),
  ).toBeVisible();
  await page.clock.fastForward(3601000);
  await expect(
    page.getByRole("button", { name: "동의하고 녹음 시작", exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("button", { name: "동의하고 녹음 시작", exact: true }),
  ).toBeVisible();
});

test("통화 중인 샘플은 한 시간 뒤에도 새로고침과 직접 삭제가 가능하다", async ({
  page,
}) => {
  await page.clock.install();
  await page.route("**/api/v1/voice-samples/vs_live/availability", (route) =>
    route.fulfill({ status: 204 }),
  );
  await page.goto("/screens/voice-enroll");
  await page.evaluate(() =>
    sessionStorage.setItem("pingpong.voiceUpload", "vs_live"),
  );
  await page.reload();
  await expect(page.getByText("샘플 삭제")).toBeVisible();
  const check = page.waitForResponse(
    "**/api/v1/voice-samples/vs_live/availability",
  );
  await page.clock.fastForward(3601000);
  await check;
  await page.reload();
  await expect(page.getByText("샘플 삭제")).toBeVisible();
  await page.route("**/api/v1/voice-samples/vs_live", (route) =>
    route.fulfill({ status: 204 }),
  );
  await page.getByText("샘플 삭제").click();
  await page.getByText("삭제하기").click();
  await expect(
    page.getByRole("button", { name: "목소리 등록", exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => sessionStorage.getItem("pingpong.voiceUpload")),
  ).toBeNull();
});

test("삭제 대화상자를 떠난 뒤 늦게 온 응답이 현재 화면을 바꾸지 않는다", async ({
  page,
}) => {
  await page.goto("/screens/set-myvoice");
  await page.evaluate(() =>
    sessionStorage.setItem("pingpong.voiceUpload", "vs_late"),
  );
  await page.reload();
  const wait = Promise.withResolvers<void>();
  await page.route("**/api/v1/voice-samples/vs_late", async (route) => {
    await wait.promise;
    await route.fulfill({ status: 204 });
  });
  await page.getByText("샘플 삭제").click();
  const request = page.waitForRequest("**/api/v1/voice-samples/vs_late");
  await page.getByText("삭제하기").click();
  await request;
  await page.getByRole("button", { name: "닫기", exact: true }).first().click();
  await expect(page).toHaveURL(/set-myvoice$/);
  await page.locator('[data-go="set-voice"]').first().click();
  await expect(page).toHaveURL(/set-voice$/);
  const before = page.url();
  wait.resolve();
  await expect
    .poll(() =>
      page.evaluate(() => sessionStorage.getItem("pingpong.voiceUpload")),
    )
    .toBeNull();
  await expect(page).toHaveURL(before);
});

test("기기 설정에서 스피커가 응답하지 않으면 재시도와 마이크 테스트가 다시 가능하다", async ({
  page,
}) => {
  await page.clock.install();
  await page.goto("/screens/set-voice");
  await page.evaluate(() => {
    AudioContext.prototype.resume = () => new Promise<void>(() => {});
  });
  await page.getByText("스피커 테스트").click();
  const record = page.getByRole("button", { name: "마이크 테스트" }).first();
  await expect(record).toBeDisabled();
  await page.clock.fastForward(6000);
  await expect(record).toBeEnabled();
  await expect(page.getByText("스피커 테스트")).toBeEnabled();
});

test("마이크 준비를 취소한 뒤 늦게 허용된 트랙을 즉시 해제한다", async ({
  page,
}) => {
  await page.goto("/screens/voice-enroll");
  await page.evaluate(() => {
    const media = navigator.mediaDevices;
    const open = media.getUserMedia.bind(media);
    media.getUserMedia = async (constraints) => {
      const stream = await open(constraints);
      await new Promise<void>((resolve) =>
        Object.assign(window, {
          allowMic: resolve,
          lateTrack: stream.getAudioTracks()[0],
        }),
      );
      return stream;
    };
  });
  await page
    .getByText(/녹음 시작/)
    .first()
    .click();
  await page.waitForFunction(() => Reflect.has(window, "allowMic"));
  await page.getByText("준비 취소").click();
  await page.evaluate(() => Reflect.get(window, "allowMic")());
  await expect
    .poll(() =>
      page.evaluate(() => Reflect.get(window, "lateTrack").readyState),
    )
    .toBe("ended");
  await expect(page.getByText(/녹음 시작/).first()).toBeEnabled();
});

async function enterVoiceRoom(page: Page) {
  await page.route("**/api/v1/rooms/test", (route) =>
    route.fulfill({ json: detail }),
  );
  await page.routeWebSocket("**/ws/rooms/test", (socket) =>
    socket.onMessage(() =>
      socket.send(
        JSON.stringify({
          type: "auth.ok",
          data: { room_id: "test", participant_id: detail.my_participant_id },
        }),
      ),
    ),
  );
  await page.evaluate(async (participantId) => {
    const source = "/src/features/room/session.ts";
    const { useSession } = await import(/* @vite-ignore */ source);
    const session = {
      roomId: "test",
      participantId,
      roomToken: "test_token",
      livekitToken: "test_livekit",
    };
    useSession.setState({
      current: {
        ...session,
        entry: {
          session,
          nickname: "게스트",
          termsAccepted: true,
          speakLang: "ko",
          listenLang: "en",
          consent: {
            voiceEnrollment: true,
            aiProcessing: true,
            transcript: false,
          },
        },
      },
    });
  }, detail.my_participant_id);
}

test("이 탭에 녹음이 없어도 방에 이미 연결된 목소리를 껐다가 다시 켠다", async ({
  page,
}) => {
  let enabled = true;
  const changes: unknown[] = [];
  await page.route(
    "**/rooms/test/participants/me/voice-sample",
    async (route) => {
      const req = route.request();
      if (req.method() === "PUT") {
        const command = req.postDataJSON();
        changes.push(command);
        enabled = command.voice_clone_on;
      }
      await route.fulfill({
        json: {
          voice_sample_id: "vs_bound",
          state: "ready",
          voice_clone_on: enabled,
          voice_sample_consent: true,
          ai_processing_consent: true,
          transcript_consent: false,
        },
      });
    },
  );
  await page.goto("/screens/set-myvoice");
  await page
    .getByRole("button", { name: "목소리 등록", exact: true })
    .waitFor();
  await enterVoiceRoom(page);
  await page.getByRole("switch", { name: /복제 끄기/ }).click();
  await expect(page.getByRole("switch", { name: /복제 켜기/ })).toBeEnabled();
  await page.getByRole("switch", { name: /복제 켜기/ }).click();
  await expect(page.getByRole("switch")).toHaveAttribute(
    "aria-checked",
    "true",
  );
  expect(changes).toEqual(
    [false, true].map((voice_clone_on) => ({
      voice_sample_id: "vs_bound",
      voice_clone_on,
      grant_voice_consent: false,
    })),
  );
});

test("목소리만 별도로 동의하고 방 토큰으로 복제를 켜고 끈다", async ({
  page,
}) => {
  let unavailable = true;
  let enabled = false,
    consent = false;
  const changes: unknown[] = [];
  await page.addInitScript(() => {
    sessionStorage.setItem(
      "pingpong.voiceUpload",
      JSON.stringify({
        id: "vs_me",
        ready: true,
        expiresAt: Date.now() + 600000,
      }),
    );
    document.cookie = "guest=private; path=/";
  });
  await page.route(
    "**/rooms/test/participants/me/voice-sample",
    async (route) => {
      const req = route.request();
      expect(await req.headerValue("cookie")).toBeNull();
      expect(await req.headerValue("authorization")).toBe("Bearer test_token");
      if (unavailable) return route.fulfill({ status: 503 });
      if (req.method() === "PUT") {
        const command = req.postDataJSON();
        changes.push(command);
        enabled = command.voice_clone_on;
        consent ||= command.grant_voice_consent;
      }
      await route.fulfill({
        json: {
          voice_sample_id: consent ? "vs_me" : null,
          state: consent ? "ready" : "none",
          voice_clone_on: enabled,
          voice_sample_consent: consent,
          ai_processing_consent: true,
          transcript_consent: true,
        },
      });
    },
  );
  await page.goto("/screens/set-myvoice");
  await page.getByText("샘플 삭제").waitFor();
  await enterVoiceRoom(page);
  await expect(page.getByText("방 목소리 확인 실패")).toBeVisible();
  unavailable = false;
  await page.getByRole("button", { name: "방 설정 다시 확인" }).click();
  await page.getByRole("switch", { name: /동의하고 복제 켜기/ }).click();
  await page.getByRole("switch", { name: /복제 끄기/ }).click();
  await expect(
    page.getByRole("switch", { name: "이 방에서 복제 켜기" }),
  ).toBeEnabled();
  expect(changes).toEqual([
    {
      voice_sample_id: "vs_me",
      voice_clone_on: true,
      grant_voice_consent: true,
    },
    {
      voice_sample_id: "vs_me",
      voice_clone_on: false,
      grant_voice_consent: false,
    },
  ]);
});

test("마이크 권한 창이 응답하지 않아도 다시 녹음할 수 있다", async ({
  page,
}) => {
  await page.clock.install();
  await page.goto("/screens/voice-enroll");
  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = () =>
      new Promise<MediaStream>(() => {});
  });
  const start = page.getByRole("button", { name: /녹음 시작/ }).first();
  await start.click();
  await expect(page.getByText("준비 취소")).toBeVisible();
  await page.clock.fastForward(16000);
  await expect(page.getByText(/마이크 응답이 없어요/)).toBeVisible();
  await expect(start).toBeEnabled();
});

test("좁은 설정에서 등록 상태와 삭제 버튼을 확인하고 사이드바를 다시 연다", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.addInitScript(() =>
    sessionStorage.setItem(
      "pingpong.voiceUpload",
      JSON.stringify({
        id: "vs_mobile",
        ready: true,
        expiresAt: Date.now() + 600000,
      }),
    ),
  );
  await page.goto("/screens/set-myvoice");
  const heading = page.getByRole("heading", { name: "내 목소리", exact: true });
  await expect(heading).toBeVisible();
  await expect
    .poll(() => heading.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
    .toBe(true);
  await expect(
    page.getByRole("button", { name: "복제음 다시 듣기" }),
  ).toBeInViewport({ ratio: 1 });
  await page.getByRole("button", { name: "사이드바 열기" }).click();
  await page.getByRole("button", { name: "사이드바 접기" }).click();
  await page.getByRole("button", { name: "샘플 삭제" }).click();
  await expect(page.getByRole("button", { name: "삭제하기" })).toBeInViewport({
    ratio: 1,
  });
});

test("기존 회원은 직접 녹음하지 않고 다음 통화부터 자동 등록을 선택하고 해제한다", async ({
  page,
}) => {
  let enabled = false;
  await page.route("**/api/v1/voice-profile", (route) => {
    if (route.request().method() === "PUT") {
      const body = route.request().postDataJSON();
      expect(body).toEqual({ ...preference, auto_voice: !enabled });
      enabled = body.auto_voice;
      return route.fulfill({ status: 204 });
    }
    return route.fulfill({
      json: { ...profile, auto_voice: enabled },
    });
  });
  await page.goto("/screens/voice-enroll");
  const option = page.getByRole("checkbox", { name: /다음 통화부터/ });
  await option.check();
  await expect(option).toBeEnabled();
  await page.reload();
  await expect(option).toBeChecked();
  await option.uncheck();
  await expect(option).toBeEnabled();
  expect(enabled).toBe(false);
});
