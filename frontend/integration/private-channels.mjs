// PrivateChannelTests가 시작한 격리된 서버, 로컬 LiveKit, 시험 세션 세 개만 사용한다.
import { chromium, expect } from "@playwright/test";

const origin = "http://127.0.0.1:" + process.env.TEST_PORT;
const capture = process.env.PP105_CAPTURE;
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
  args: [
    "--use-fake-device-for-media-stream",
    "--use-fake-ui-for-media-stream",
  ],
});

async function session(cookie) {
  const context = await browser.newContext({
    locale: "ko-KR",
    viewport: { width: 1280, height: 800 },
  });
  await context.addCookies([{ url: origin, name: "SESSION", value: cookie }]);
  context.setDefaultTimeout(8000);
  return context;
}

// Spring 정적 리소스에는 SPA의 주소 대체 처리가 없다.
async function open(context, screen, channel) {
  const page = await context.newPage();
  page.on("pageerror", (error) => console.log("브라우저 오류", error.message));
  const query = new URLSearchParams({
    server_id: "s_105p",
    ...(channel && { channel_id: channel }),
  });
  await page.addInitScript(
    (path) => {
      if (location.pathname === "/index.html")
        history.replaceState(null, "", path);
    },
    "/screens/" + screen + "?" + query,
  );
  await page.goto(origin + "/index.html");
  return page;
}

const channels = (page) => page.getByRole("navigation", { name: "서버 채널" });
const link = (page, name) => channels(page).getByRole("link", { name });
async function shot(page, name) {
  if (capture) await page.screenshot({ path: `${capture}/${name}.png` });
}

/** 음성방에 들어가 통화 서버 연결까지 기다리고, 그 연결이 닫힌 시각을 돌려준다. */
async function enter(page, name, agreed = false) {
  const connected = page.waitForEvent("websocket", (socket) =>
    socket.url().startsWith("ws://localhost:7880"),
  );
  await link(page, name).click();
  // 한 번 동의한 사람은 누르면 바로 들어간다.
  if (!agreed)
    await page.getByRole("button", { name: "동의하고 입장" }).click();
  const socket = await connected;
  const closed = new Promise((done) =>
    socket.on("close", () => done(Date.now())),
  );
  await expect(
    page.getByRole("button", { name: "마이크", exact: true }).first(),
  ).toBeVisible();
  return { closed };
}

try {
  const owner = await session(process.env.TEST_OWNER);
  const allowed = await session(process.env.TEST_ALLOWED);
  const hidden = await session(process.env.TEST_HIDDEN);

  // 허용한 사람에게만 보이고, 주소를 직접 열어도 들어갈 수 없다.
  const outside = await open(hidden, "channel-voice", "c_105_voice");
  await expect(outside.getByText("채널을 찾을 수 없어요.")).toBeVisible();
  await expect(link(outside, "모두의 음성")).toBeVisible();
  await expect(link(outside, "운영진")).toHaveCount(0);
  await expect(channels(outside)).not.toContainText("운영");
  await expect(
    channels(outside).getByRole("button", { name: /채널 메뉴$/ }),
  ).toHaveCount(0);
  await shot(outside, "1-hidden");
  const refused = await hidden.request.post(
    origin + "/api/v1/channels/c_105_voice/join",
    {
      data: {
        speak_lang: "ko",
        listen_lang: "ko",
        consents: {
          ai_processing: true,
          voice_sample: false,
          transcript: false,
        },
      },
    },
  );
  expect(refused.status()).toBe(403);

  const member = await open(allowed, "channel-text", "c_105_text");
  await expect(link(member, "운영진")).toBeVisible();
  await shot(member, "2-allowed");
  const call = await enter(member, "운영진");
  console.log("통화 연결");

  // 이름을 바꾸면 이미 열어 둔 다른 사람의 목록도 바뀐다.
  const manager = await open(owner, "channel-text", "c_105_text");
  const row = channels(manager);
  await row.getByRole("button", { name: "모두의 음성 채널 메뉴" }).click();
  // 공용 메뉴 규칙 때문에 높이가 0이 되거나 목록이 옆으로 밀린 적이 있다.
  const rename = row.getByRole("button", { name: "이름 바꾸기" });
  await expect(rename).toBeInViewport({ ratio: 1 });
  expect(
    await manager
      .locator(".server-tree")
      .evaluate((tree) => tree.scrollWidth - tree.clientWidth),
  ).toBe(0);
  await shot(manager, "3-menu");
  await rename.click();
  const names = manager.getByRole("dialog", { name: "채널 이름 바꾸기" });
  // 창을 닫으면 키보드 초점이 여는 버튼으로 돌아온다. jsdom은 창 밖의 초점을 막지 않아 여기서 본다.
  const opener = row.getByRole("button", { name: "모두의 음성 채널 메뉴" });
  await manager.keyboard.press("Escape");
  await expect(names).toHaveCount(0);
  await expect(opener).toBeFocused();
  await opener.click();
  await rename.click();
  await names.getByLabel("채널 이름").fill("새벽 배그");
  await shot(manager, "4-rename");
  await names.getByRole("button", { name: "저장" }).click();
  await expect(link(manager, "새벽 배그")).toBeVisible();
  await expect(link(outside, "새벽 배그")).toBeVisible();

  // 권한 화면에서 역할을 빼면 통화 중이던 민재만 나가고, 돌려주면 다시 들어온다.
  await row.getByRole("button", { name: "운영진 채널 메뉴" }).click();
  await row.getByRole("link", { name: "권한 설정" }).click();
  await manager.getByRole("button", { name: "운영진 역할" }).click();
  const enterable = manager.getByRole("group", { name: "채널 보기와 입장" });
  async function saveAccess(choice) {
    await enterable.getByRole("button", { name: choice }).click();
    await manager.getByRole("button", { name: "변경 저장" }).click();
    await expect(manager.getByText("채널 권한을 저장했습니다.")).toBeVisible();
  }
  const saved = manager
    .waitForRequest((request) => request.method() === "PUT")
    .then(() => Date.now());
  await saveAccess("상속");
  await expect(
    member.getByText("채널을 볼 수 있는 권한이 바뀌어서 통화가 끝났어요."),
  ).toBeVisible();
  console.log(
    "권한을 잃고 통화가 끝날 때까지",
    (await call.closed) - (await saved),
    "ms",
  );
  await expect(link(member, "운영진")).toHaveCount(0);
  await shot(member, "9-access-lost");
  await expect(link(manager, "운영진")).not.toContainText("명");
  await shot(manager, "10-permissions");
  await saveAccess("허용");
  // 서버 목록은 5초마다 다시 받는다.
  await expect(link(member, "운영진")).toBeVisible({ timeout: 10_000 });
  const again = await enter(member, "운영진", true);

  // 보고 있던 글 채널도 권한을 잃으면 열린 화면에서 사라진다.
  const reader = await open(allowed, "channel-text", "c_105_text");
  await expect(
    reader.getByRole("heading", { name: "운영 기록" }),
  ).toBeVisible();
  const settings = origin + "/api/v1/channels/c_105_text/permissions";
  const { version } = await (await owner.request.get(settings)).json();
  const closed = await owner.request.put(settings, {
    data: { operation: "reset", version },
  });
  expect(closed.status()).toBe(200);
  const revoked = Date.now();
  await expect(reader.getByText("채널을 찾을 수 없어요.")).toBeVisible({
    timeout: 10_000,
  });
  console.log("열어 둔 글 채널이 사라질 때까지", Date.now() - revoked, "ms");
  await expect(link(reader, "운영 기록")).toHaveCount(0);
  const messages = await allowed.request.get(
    origin + "/api/v1/channels/c_105_text/messages",
  );
  expect(messages.status()).toBe(403);
  await reader.close();

  // 휴대폰 너비에서도 맨 아래 채널의 메뉴와 삭제 창이 화면 안에 들어온다.
  await manager.setViewportSize({ width: 375, height: 667 });
  await manager.getByRole("button", { name: "사이드바 열기" }).click();
  await row.getByRole("button", { name: "운영진 채널 메뉴" }).click();
  await shot(manager, "7-phone-menu");
  for (const name of ["이름 바꾸기", "채널 삭제"])
    await expect(row.getByRole("button", { name })).toBeInViewport({
      ratio: 1,
    });
  await row.getByRole("button", { name: "채널 삭제" }).click();
  await shot(manager, "8-phone-delete");
  const narrow = manager.getByRole("dialog");
  for (const name of ["취소", "채널 삭제"])
    await expect(narrow.getByRole("button", { name })).toBeInViewport({
      ratio: 1,
    });
  expect(
    await manager.evaluate(
      () => document.documentElement.scrollWidth - innerWidth,
    ),
  ).toBeLessThanOrEqual(0);
  await narrow.getByRole("button", { name: "취소" }).click();
  await expect(
    row.getByRole("button", { name: "운영진 채널 메뉴" }),
  ).toBeFocused();
  await manager.setViewportSize({ width: 1280, height: 800 });

  // 통화 중인 채널을 지우면 모두에게 이유를 알리고 통화 서버 연결까지 끊는다. 먼저 들어온 민재가 방장이다.
  const second = await open(owner, "channel-text", "c_105_text");
  const secondCall = await enter(second, "운영진");
  await expect(link(manager, "운영진")).toContainText("2명");
  await row.getByRole("button", { name: "운영진 채널 메뉴" }).click();
  await row.getByRole("button", { name: "채널 삭제" }).click();
  const remove = manager.getByRole("dialog");
  await expect(remove).toContainText("지금 2명이 통화 중이에요.");
  const submit = remove.getByRole("button", { name: "채널 삭제" });
  await expect(submit).toBeDisabled();
  await remove.getByRole("textbox").fill("운영진");
  await shot(manager, "5-delete");
  // 누르는 데 걸린 시간은 빼고 요청이 나간 때부터 잰다.
  const sent = manager
    .waitForRequest((request) => request.method() === "DELETE")
    .then(() => Date.now());
  await submit.click();
  for (const page of [member, second])
    await expect(
      page.getByText("채널이 지워져서 통화가 끝났어요."),
    ).toBeVisible();
  for (const { closed } of [again, secondCall])
    console.log("통화가 끝날 때까지", (await closed) - (await sent), "ms");
  for (const page of [member, manager])
    await expect(link(page, "운영진")).toHaveCount(0);
  await expect(link(member, "새벽 배그")).toBeVisible();
  await shot(member, "6-ended");
} catch (error) {
  console.log(error);
  process.exitCode = 1;
} finally {
  await browser.close();
}
