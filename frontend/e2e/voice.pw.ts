import detail from "../../contracts/room/detail.response.json" with { type: "json" };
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
test("별도 동의, 시험음, 한 번 녹음, 문장별 교체·삭제, 업로드와 직접 삭제", async ({
  page,
}) => {
  const backend = process.env.PP22_TEST_API;
  let uploaded: Buffer;
  let lengths: number[];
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
        uploaded = route.request().postDataBuffer()!;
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
  const start = page.getByRole("button", { name: "녹음 시작" }).first();
  const submit = page.getByRole("button", { name: "샘플 업로드" });
  await expect(start).toBeDisabled();
  await page.getByText("기본 스피커 시험음 재생").click();
  await expect(page.getByText(/들리지 않으면/)).toBeVisible();
  await page.getByRole("checkbox").check();
  await page.evaluate(() => {
    const context = new AudioContext();
    let first = true;
    navigator.mediaDevices.getUserMedia = async () => {
      await context.resume();
      const destination = context.createMediaStreamDestination();
      // 첫 녹음은 0.5초씩 쉬고, 구간 교체 때는 한 문장만 읽는다.
      const frequencies = first ? [330, 440, 550] : [660];
      first = false;
      frequencies.forEach((frequency, i) => {
        const tone = context.createOscillator();
        tone.frequency.value = frequency;
        tone.connect(destination);
        const at = context.currentTime + 0.2 + i * 1.3;
        tone.start(at);
        tone.stop(at + 0.8);
      });
      return destination.stream;
    };
  });
  async function record(button = start, all = false) {
    await button.click();
    const stop = page.getByRole("button", { name: "녹음 종료" });
    await expect(stop).toBeEnabled();
    const meter = page.getByLabel("마이크 입력 레벨");
    await expect(meter).toBeVisible();
    await expect(meter).toHaveAttribute("aria-valuenow", /^[1-9]/);
    await expect(page.getByRole("timer")).toHaveText(
      all ? /00:04 \/ 00:18/ : /00:01 \/ 00:12/,
      { timeout: 7000 },
    );
    await stop.click();
    await expect(page.locator("audio")).toHaveCount(3);
  }
  async function previewLengths() {
    return page.$$eval("audio", (players) =>
      Promise.all(
        players.map(async (player) => {
          const wav = await fetch(player.src).then((r) => r.arrayBuffer());
          return (wav.byteLength - 44) / 2;
        }),
      ),
    );
  }
  await record(start, true);
  const original = await previewLengths();
  await expect(submit).toBeEnabled();
  // 두 번째 입력은 한 문장뿐이다. 전부 다시 녹음하다 실패해도 기존 세 구간만 남아야 한다.
  await record(page.getByRole("button", { name: "전체 다시 녹음" }), true);
  await expect(page.getByText(/이전 녹음/)).toBeVisible();
  expect(await previewLengths()).toEqual(original);
  expect(puts).toBe(0);
  await page.getByRole("button", { name: "삭제", exact: true }).nth(1).click();
  await expect(page.locator("audio")).toHaveCount(2);
  await expect(submit).toBeDisabled();
  await record();
  lengths = await previewLengths();
  expect(lengths).toEqual([original[0], expect.any(Number), original[2]]);
  await record(page.getByText("다시 녹음", { exact: true }).first());
  lengths = await previewLengths();
  await expect(submit).toBeEnabled();
  expect(puts).toBe(0);
  const notice = page.getByText(/업로드하면 AI가 세 문장을/);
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
        expect(puts).toBe(backend ? 1 : 2);
        expect(route.request().postDataJSON()).toEqual(preview);
        await route.fulfill({
          status: 409,
          json: { code: "VOICE_CLONE_UNAVAILABLE" },
        });
      },
    );
  if (!backend)
    await page.route(
      "**/api/v1/voice-samples/vs_fake/recognize",
      async (route) => {
        const input = route.request().postDataJSON();
        expect(input.consent).toBe(true);
        expect(input.clip_samples).toHaveLength(3);
        expect(input.clip_samples).toEqual(lengths);
        let offset = 44;
        for (const [i, length] of lengths.entries()) {
          expect(length).toBeGreaterThanOrEqual(8000);
          expect(length).toBeLessThanOrEqual(208000);
          offset += length * 2;
          if (i < 2) {
            const gap = uploaded.subarray(offset, offset + 8000);
            expect(gap.equals(Buffer.alloc(8000))).toBe(true);
            offset += 8000;
          }
        }
        expect(uploaded.length).toBe(offset);
        await route.fulfill({
          json: {
            texts: [
              "내가 먼저 들어갈게, 엄호해 줘.",
              "다른 문장",
              "준비되면 다 같이 출발하자.",
            ],
          },
        });
      },
    );
  await submit.click();
  if (!backend) {
    await expect(page.getByText("다른 문장")).toBeVisible();
    await expect(page.getByText(/문구가 달라요/)).toBeVisible();
    await page.getByText("2번 다시 녹음").click();
    await expect(page.locator("audio")).toHaveCount(2);
    expect(deletes).toBe(1);
    await record();
    lengths = await previewLengths();
    await submit.click();
    await page.getByText("확인하고 복제음 만들기").click();
  } else {
    await page
      .getByRole("button", { name: /복제음 만들기/ })
      .click({ timeout: 25000 });
  }
  if (!backend) {
    await expect(page.getByText("복제 다시 시도")).toBeVisible();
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
  await expect(page.getByText("기본 목소리 사용 중")).toBeVisible();
  expect(puts).toBe(backend ? 1 : 2);
  await page.reload();
  await page.getByText("샘플 삭제").click();
  await page.getByText("삭제하기").click();
  await expect(
    page.getByRole("button", { name: "목소리 등록", exact: true }),
  ).toBeVisible();
  expect(deletes).toBe(backend ? 1 : 2);
});

test("동의 철회 시 녹음을 비우고 마이크를 해제한다", async ({ page }) => {
  await page.goto("/screens/voice-enroll");
  await page.evaluate(() => {
    const media = navigator.mediaDevices;
    const open = media.getUserMedia.bind(media);
    media.getUserMedia = async (constraints) => {
      const stream = await open(constraints);
      Object.assign(window, { testTrack: stream.getAudioTracks()[0] });
      return stream;
    };
  });
  const consent = page.getByRole("checkbox");
  await consent.check();
  await page.getByRole("button", { name: "녹음 시작" }).first().click();
  await expect(page.getByRole("button", { name: "녹음 종료" })).toBeVisible();
  await consent.uncheck();
  await expect
    .poll(() =>
      page.evaluate(() => Reflect.get(window, "testTrack").readyState),
    )
    .toBe("ended");
  await expect(page.locator("audio")).toHaveCount(0);
  await expect(page.getByText("녹음 시작").first()).toBeDisabled();
  await expect(page.getByText("기본 목소리로 계속")).toBeEnabled();
});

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
  await page.clock.fastForward(3601000);
  await expect(page.getByRole("checkbox")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("checkbox")).toBeVisible();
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

test("스피커가 응답하지 않으면 재시도와 녹음이 다시 가능하다", async ({
  page,
}) => {
  await page.clock.install();
  await page.goto("/screens/voice-enroll");
  await page.evaluate(() => {
    AudioContext.prototype.resume = () => new Promise<void>(() => {});
  });
  await page.getByRole("checkbox").check();
  await page.getByText("기본 스피커 시험음 재생").click();
  const record = page.getByRole("button", { name: "녹음 시작" }).first();
  await expect(record).toBeDisabled();
  await page.clock.fastForward(6000);
  await expect(record).toBeEnabled();
  await expect(page.getByText("기본 스피커 시험음 재생")).toBeEnabled();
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
  await page.getByRole("checkbox").check();
  await page.getByText("녹음 시작").first().click();
  await page.waitForFunction(() => Reflect.has(window, "allowMic"));
  await page.getByText("준비 취소").click();
  await page.evaluate(() => Reflect.get(window, "allowMic")());
  await expect
    .poll(() =>
      page.evaluate(() => Reflect.get(window, "lateTrack").readyState),
    )
    .toBe("ended");
  await expect(page.getByText("녹음 시작").first()).toBeEnabled();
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
  await page.getByText("기본 목소리 사용 중").first().waitFor();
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
  await page.getByRole("checkbox").check();
  const start = page.getByRole("button", { name: "녹음 시작" }).first();
  await start.click();
  await expect(page.getByText("준비 취소")).toBeVisible();
  await page.clock.fastForward(16000);
  await expect(page.getByText(/마이크 응답이 없어요/)).toBeVisible();
  await expect(start).toBeEnabled();
});
