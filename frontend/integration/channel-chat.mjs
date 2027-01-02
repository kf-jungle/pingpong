// MessageTests가 시작한 격리된 로컬 서버와 테스트 세션만 사용한다.
import { chromium, expect } from "@playwright/test";
const origin = "http://127.0.0.1:" + process.env.TEST_PORT;
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
});
const channel = "/api/v1/channels/c_41/messages";
const pages = [];
const settings = "**/api/v1/me/notification-settings";
async function open(cookie, id, existing, failRead = false) {
  const context = existing ?? (await browser.newContext({ locale: "ko-KR" }));
  if (!existing)
    await context.addCookies([{ url: origin, name: "SESSION", value: cookie }]);
  const page = await context.newPage();
  pages.push(page);
  page.setDefaultTimeout(8000);
  await page.addInitScript((channelId) => {
    if (location.pathname !== "/index.html") return;
    history.replaceState(
      null,
      "",
      "/screens/channel-text?channel_id=" + channelId,
    );
    window.alerts = [];
    window.titles = [];
    Object.defineProperty(window, "Notification", {
      value: class {
        static permission = "granted";
        constructor(title, options) {
          window.alerts.push(options.body);
          window.titles.push(title);
        }
      },
    });
    window.eventTypes = [];
    const Socket = window.WebSocket;
    window.WebSocket = class extends Socket {
      constructor(...args) {
        super(...args);
        if (this.url.endsWith("/ws/me")) {
          window.chatSocket = this;
          this.addEventListener("message", ({ data }) =>
            window.eventTypes.push(JSON.parse(data).type),
          );
        }
      }
    };
  }, id);
  page.on("pageerror", (e) => console.log("브라우저 오류", e.message));
  if (failRead) await page.route(settings, (route) => route.abort());
  await page.goto(origin + "/index.html");
  if (failRead) {
    const retry = page.getByRole("button", { name: "채널 다시 불러오기" });
    await expect(retry).toBeVisible();
    await page.unroute(settings);
    await retry.click();
  }
  await expect(page.getByRole("combobox", { name: "대화 채널" })).toHaveCount(
    0,
  );
  await expect(
    page
      .getByRole("navigation", { name: "서버 채널" })
      .locator('a[aria-current="page"]'),
  ).toHaveAttribute(
    "href",
    "/screens/" +
      (id === "c_42" ? "channel-notice" : "channel-text") +
      "?server_id=s_41&channel_id=" +
      id,
  );
  await page.waitForFunction(() => window.chatSocket?.readyState === 1);
  await page.waitForLoadState("networkidle");
  return page;
}
async function disconnect(page) {
  await page.evaluate(
    () =>
      new Promise((resolve) => {
        window.chatSocket.addEventListener("close", () => resolve(), {
          once: true,
        });
        window.chatSocket.close();
      }),
  );
  await page.context().setOffline(true);
}
async function reconnect(page) {
  await page.context().setOffline(false);
  await page.waitForFunction(() => window.chatSocket?.readyState === 1, null, {
    timeout: 22000,
  });
}
async function send(page, text) {
  const input = page.getByRole("textbox", { name: "메시지 입력" });
  await input.focus();
  await page.keyboard.insertText(text);
  await input.press("Enter");
  await expect(input).toHaveValue("");
}
const bubbles = (page, text) =>
  page.getByRole("article").filter({ hasText: text });
const popups = (page) => page.evaluate(() => window.alerts);
try {
  const a = await open(process.env.TEST_A, "c_41");
  // 기본 설정에서는 소유자도 권한을 편집할 수 없으며 원래 채널로 돌아올 수 있다.
  const permissions = a.waitForResponse(
    (res) =>
      res.url() === origin + "/api/v1/channels/c_41/permissions" &&
      res.request().method() === "GET",
  );
  await a.getByRole("link", { name: "일반 권한 설정" }).click();
  expect((await permissions).status()).toBe(501);
  await expect(
    a.getByText("채널 권한 설정이 아직 활성화되지 않았습니다."),
  ).toBeVisible();
  await expect(a.getByRole("button", { name: "변경 저장" })).toHaveCount(0);
  await a.getByRole("link", { name: "이전 채널로 돌아가기" }).click();
  await expect(a).toHaveURL(
    origin + "/screens/channel-text?server_id=s_41&channel_id=c_41",
  );
  await expect(a.getByRole("textbox", { name: "메시지 입력" })).toBeEnabled();
  const b = await open(process.env.TEST_B, "c_42");
  await expect(b.getByText("읽기 전용 채널입니다.")).toBeVisible();
  // 커서를 문장 중간으로 옮겨 멘션을 검색하고 뒤의 글을 유지한다.
  const box = a.getByRole("textbox", { name: "메시지 입력" });
  await box.fill("지금 접속 확인");
  await box.press("Home");
  for (let i = 0; i < 3; i++) await box.press("ArrowRight");
  await a.keyboard.insertText("@여");
  await expect(a.getByRole("button", { name: "여름#0114" })).toBeVisible();
  await box.press("Enter");
  await expect(box).toHaveValue("지금 @여름 접속 확인");
  await box.press("Enter");
  await expect(box).toHaveValue("");
  await expect.poll(() => popups(b)).toHaveLength(1);
  expect(await b.evaluate(() => window.titles)).toEqual([
    "해솔 · 테스트 서버 #일반",
  ]);
  await expect(bubbles(a, "접속 확인")).toHaveCount(1);
  await b
    .getByRole("navigation", { name: "서버 채널" })
    .getByRole("link", { name: "일반", exact: true })
    .click();
  await expect(bubbles(b, "접속 확인")).toHaveCount(1);
  await expect(bubbles(b, "접속 확인").locator("p")).toHaveText(
    "지금 @여름 접속 확인",
  );
  await expect(bubbles(b, "접속 확인").locator("mark[data-self]")).toHaveText(
    "@여름",
  );
  const mine = b.getByRole("button", { name: "내 멘션", exact: true });
  await mine.click();
  await expect(mine).toHaveAttribute("aria-pressed", "true");
  await expect(bubbles(b, "접속 확인")).toHaveCount(1);
  await mine.click();
  await expect(mine).toHaveAttribute("aria-pressed", "false");
  await b.bringToFront();
  // 서버에 도착하지 않은 글은 목록에서 직접 삭제하고 다른 초안은 유지한다.
  await a.route("**" + channel, (r) => r.abort(), { times: 1 });
  await send(a, "전송 중 끊김");
  const failed = bubbles(a, "전송 중 끊김");
  await expect(failed.getByRole("alert")).toContainText("전송에 실패");
  await box.fill("새 초안");
  await failed.getByRole("button", { name: "삭제", exact: true }).click();
  await expect(failed).toHaveCount(0);
  await expect(box).toHaveValue("새 초안");
  await expect(bubbles(b, "전송 중 끊김")).toHaveCount(0);
  await box.fill("");
  await a.route(
    "**" + channel,
    async (route) => {
      const response = await route.fetch();
      expect(response.status()).toBe(201);
      await route.abort();
    },
    { times: 1 },
  );
  await a.getByRole("textbox", { name: "메시지 입력" }).fill("응답 유실");
  await a.getByRole("button", { name: "보내기", exact: true }).click();
  await expect(bubbles(b, "응답 유실")).toHaveCount(1);
  const retry = a.waitForResponse(
    (r) => r.url().endsWith(channel) && r.request().method() === "POST",
  );
  await a.getByRole("button", { name: "재전송", exact: true }).click();
  expect((await retry).status()).toBe(200);
  await expect(bubbles(a, "응답 유실")).toHaveCount(1);
  await expect(bubbles(b, "응답 유실")).toHaveCount(1);
  expect(await popups(b)).toHaveLength(1);

  await mine.click();
  await expect(bubbles(b, "응답 유실")).toHaveCount(0);
  await mine.click();
  await expect(bubbles(b, "응답 유실")).toHaveCount(1);
  // 브라우저 연결만 끊고 서버의 실제 저장과 커밋 후 발송을 그대로 실행한다.
  await b
    .getByRole("navigation", { name: "서버 채널" })
    .getByRole("link", { name: "공지", exact: true })
    .click();
  await disconnect(b);
  const post = async (n) => {
    const res = await a.request.post(origin + channel, {
      data: {
        client_message_id: "offline-" + n,
        text: (n === 55 ? "<@u_b> " : "") + "누락 글 " + n,
      },
    });
    expect(res.status()).toBe(201);
  };
  for (let n = 1; n <= 105; n += 5)
    await Promise.all(Array.from({ length: 5 }, (_, i) => post(n + i)));
  // 두 번째 복구 요청을 한 번 끊어도 첫 페이지에서 센 글을 잃거나 중복 집계하지 않는다.
  let lostPage = false;
  const failSecond = async (route) => {
    const query = new URL(route.request().url()).searchParams;
    if (!lostPage && query.get("after") === "102") {
      lostPage = true;
      await route.abort();
    } else await route.continue();
  };
  await b.route("**" + channel + "?*", failSecond);
  await reconnect(b);
  await expect.poll(() => lostPage).toBe(true);
  expect(await popups(b)).toHaveLength(1);
  await b.unroute("**" + channel + "?*", failSecond);
  await expect
    .poll(() => popups(b), { timeout: 15000 })
    .toEqual([
      "지금 @여름 접속 확인",
      "#일반 · 새 메시지 105개 · 그중 내 멘션 1개",
    ]);
  await b
    .getByRole("navigation", { name: "서버 채널" })
    .getByRole("link", { name: "일반", exact: true })
    .click();
  await expect(b.getByRole("article")).toHaveCount(50);
  await b.getByRole("log").evaluate((el) => (el.scrollTop = 0));
  await expect(b.getByRole("article")).toHaveCount(100);
  await b.getByRole("log").evaluate((el) => (el.scrollTop = 0));
  await expect(b.getByRole("article")).toHaveCount(107);
  await expect(bubbles(b, "접속 확인")).toHaveCount(1);
  await disconnect(b);
  await send(a, "복구 중 새 글");
  await reconnect(b);
  await expect(bubbles(b, "복구 중 새 글")).toHaveCount(1);
  await expect(b.getByRole("article")).toHaveCount(108);
  await send(b, "회신 완료");
  await expect(bubbles(a, "회신 완료")).toHaveCount(1);
  await expect(b.getByRole("article")).toHaveCount(109);
  expect(await popups(b)).toHaveLength(2);
  for (const [width, height] of [
    [1280, 800],
    [390, 844],
  ]) {
    await b.setViewportSize({ width, height });
    if (width < 760)
      await expect(
        b.getByRole("button", { name: "사이드바 열기" }),
      ).toBeVisible();
    await expect
      .poll(() => b.getByRole("log").evaluate((el) => el.clientWidth))
      .toBeGreaterThan(Math.min(300, width - 50));
    await b
      .getByRole("textbox", { name: "메시지 입력" })
      .click({ trial: true });
    await expect(
      b.getByRole("textbox", { name: "메시지 입력" }),
    ).toBeInViewport();
    expect(
      await b.getByRole("log").evaluate((el) => el.clientHeight),
    ).toBeGreaterThan(100);
    if (process.env.PP41_SCREENSHOTS)
      await b.screenshot({
        path: process.env.PP41_SCREENSHOTS + "/chat-" + width + ".png",
      });
  }
  // 같은 계정에서 저장한 채널 무음은 재접속 뒤 개인 멘션에만 예외가 적용된다.
  // 대화창에서 바로 변경하고, 저장 실패 시 기존 값을 유지한다.
  const quick = b.getByRole("button", { name: "이 채널 알림", exact: true });
  const group = b.getByRole("group", { name: "이 채널 알림" });
  await quick.click();
  await b.route(settings, (route) => route.abort(), { times: 1 });
  await group.getByRole("button", { name: "멘션만", exact: true }).click();
  await expect(group.getByRole("alert")).toContainText("저장하지 못했어요");
  await expect(quick).toContainText("모든 메시지");
  await group.getByRole("button", { name: "멘션만", exact: true }).click();
  await expect(quick).toContainText("멘션만");
  await quick.click();
  await group.getByRole("button", { name: "기본값으로 복원" }).click();
  await expect(quick).toContainText("모든 메시지");
  await b.getByRole("link", { name: "채널 알림 설정" }).click();
  const general = b.getByRole("button", { name: "테스트 서버 일반 알림" });
  const loseSave = (route) =>
    route.request().method() === "PATCH" ? route.abort() : route.continue();
  await b.route(settings, loseSave);
  await general.click();
  await b
    .getByRole("group", { name: "테스트 서버 일반 알림" })
    .getByRole("button", { name: "무음", exact: true })
    .click();
  await expect(b.getByRole("alert")).toContainText("저장하지 못했어요");
  await expect(general).toHaveText("모든 메시지");
  await b.unroute(settings, loseSave);
  await b.getByRole("button", { name: "다시 시도", exact: true }).click();
  await expect(general).toHaveText("무음");
  const exception = b.getByRole("checkbox", { name: /무음 채널에서도/ });
  await exception.click();
  await expect(exception).toBeChecked();
  await expect(b.getByText("저장했어요.", { exact: true })).toBeVisible();
  await disconnect(b);
  await send(a, "무음인 글");
  await a.getByRole("button", { name: "멤버 멘션" }).click();
  await a.getByRole("button", { name: "여름#0114" }).click();
  await send(a, "무음 예외");
  await reconnect(b);
  await expect.poll(() => popups(b)).toHaveLength(3);
  expect((await popups(b)).at(-1)).toBe(
    "#일반 · 새 메시지 1개 · 그중 내 멘션 1개",
  );
  await expect(general).toHaveText("무음");
  await expect(exception).toBeChecked();
  // 두 탭이 각각 W12와 W17을 모두 받아도 같은 기기에서는 한 번만 알린다.
  const second = await open(null, "c_42", b.context(), true);
  for (const page of [b, second])
    await page.evaluate(() => (window.eventTypes.length = 0));
  await a.getByRole("button", { name: "멤버 멘션" }).click();
  await a.getByRole("button", { name: "여름#0114" }).click();
  await send(a, "탭 두 개");
  for (const page of [b, second])
    await expect
      .poll(() => page.evaluate(() => window.eventTypes))
      .toEqual(["message.created", "mention.created"]);
  await expect
    .poll(async () => [...(await popups(b)), ...(await popups(second))])
    .toHaveLength(4);
  await expect(general).toHaveText("무음");
  expect([...(await popups(b)).slice(3), ...(await popups(second))]).toEqual([
    "@여름 탭 두 개",
  ]);
  // 같은 기기의 두 탭이 동시에 복구하더라도 한 채널의 요약을 둘로 나누지 않는다.
  await Promise.all([disconnect(b), disconnect(second)]);
  for (let i = 0; i < 20; i++) {
    const res = await a.request.post(origin + channel, {
      data: {
        client_message_id: "two-tabs-" + i,
        text: "<@u_b> 동시 복구 " + i,
      },
    });
    expect(res.status()).toBe(201);
  }
  const restored = [b, second].map((page) =>
    page.waitForResponse(
      (r) => r.url().includes(channel + "?after=112") && r.ok(),
    ),
  );
  await Promise.all([reconnect(b), reconnect(second)]);
  await Promise.all(restored);
  await expect
    .poll(async () => [...(await popups(b)), ...(await popups(second))])
    .toContain("#일반 · 새 메시지 20개 · 그중 내 멘션 20개");
  expect([...(await popups(b)), ...(await popups(second))]).toHaveLength(5);
  // 순번이 늘지 않아도 재접속하면 이전 글의 편집과 삭제를 반영한다.
  const observer = await open(process.env.TEST_B, "c_41");
  await send(a, "재접속 수정 전");
  await send(a, "재접속 삭제 대상");
  await expect(bubbles(observer, "재접속 삭제 대상")).toHaveCount(1);
  await disconnect(observer);
  const old = bubbles(a, "재접속 수정 전");
  await old.getByRole("button", { name: "메시지 작업" }).click();
  await old.getByRole("button", { name: "수정", exact: true }).click();
  await a
    .getByRole("textbox", { name: "수정할 메시지" })
    .fill("재접속 수정 완료");
  await a.route("**" + channel + "/*", (route) => route.abort(), { times: 1 });
  await old.getByRole("button", { name: "저장", exact: true }).click();
  await expect(old.getByRole("alert")).toContainText("변경하지 못했어요");
  await expect(old.getByRole("textbox")).toHaveValue("재접속 수정 완료");
  await old.getByRole("button", { name: "저장", exact: true }).click();
  await expect(bubbles(a, "재접속 수정 완료")).toHaveCount(1);
  const removed = bubbles(a, "재접속 삭제 대상");
  await removed.getByRole("button", { name: "메시지 작업" }).click();
  await removed.getByRole("button", { name: "삭제", exact: true }).click();
  await a.route("**" + channel + "/*", (route) => route.abort(), { times: 1 });
  await removed.getByRole("button", { name: "삭제 확인" }).click();
  await expect(removed.getByRole("alert")).toContainText("변경하지 못했어요");
  await removed.getByRole("button", { name: "삭제 확인" }).click();
  await expect(removed).toHaveCount(0);
  await reconnect(observer);
  await expect(bubbles(observer, "재접속 수정 완료")).toHaveCount(1);
  await expect(bubbles(observer, "재접속 삭제 대상")).toHaveCount(0);
  // 쓰기가 막힌 위임 운영자는 동료의 글을 삭제할 수 있지만 수정하거나 소유자 글을 지울 수 없다.
  const roles = await a.context().newPage();
  pages.push(roles);
  roles.setDefaultTimeout(7000);
  await roles.addInitScript(() => {
    if (location.pathname === "/index.html")
      history.replaceState(null, "", "/screens/roles?server_id=s_41");
  });
  await roles.goto(origin + "/index.html");
  async function setMessagePermission(enabled) {
    await roles.getByRole("button", { name: "운영 수정" }).click();
    const check = roles.getByRole("checkbox", { name: "메시지 관리" });
    await expect(check).toBeChecked({ checked: !enabled });
    await check.setChecked(enabled);
    if (enabled && process.env.PP41_SCREENSHOTS) {
      for (const width of [1280, 390]) {
        await roles.setViewportSize({ width, height: 850 });
        await check.scrollIntoViewIfNeeded();
        await roles.screenshot({
          path: process.env.PP41_SCREENSHOTS + "/pp60-role-" + width + ".png",
        });
      }
      await roles.setViewportSize({ width: 1280, height: 850 });
    }
    const response = roles.waitForResponse(
      (r) => r.request().method() === "PATCH" && r.url().endsWith("/roles/mod"),
    );
    await roles.getByRole("button", { name: "저장", exact: true }).click();
    expect((await (await response).json()).manage_messages).toBe(enabled);
    await expect(roles.getByText("변경 후 목록을 갱신했어요.")).toBeVisible();
  }
  await setMessagePermission(true);
  const moderator = await open(process.env.TEST_MOD, "c_41");
  await expect(moderator.getByText("읽기 전용 채널입니다.")).toBeVisible();
  await expect(
    moderator.getByRole("textbox", { name: "메시지 입력" }),
  ).toHaveCount(0);
  const protectedMessage = bubbles(moderator, "재접속 수정 완료");
  await expect(protectedMessage).toHaveCount(1);
  async function checkReportOnly(item) {
    const trigger = item.getByRole("button", { name: "메시지 작업" });
    const box = await item.boundingBox();
    await trigger.click();
    await expect(
      item.getByRole("button", { name: "신고", exact: true }),
    ).toBeInViewport();
    await expect(
      item.getByRole("button", { name: /^(수정|삭제)$/ }),
    ).toHaveCount(0);
    expect((await item.boundingBox()).height).toBe(box.height);
    await trigger.press("Escape");
    await expect(
      item.getByRole("group", { name: "메시지 작업 목록" }),
    ).toHaveCount(0);
  }
  await checkReportOnly(protectedMessage);
  await send(observer, "위임 삭제 대상");
  const delegated = bubbles(moderator, "위임 삭제 대상");
  await delegated.getByRole("button", { name: "메시지 작업" }).click();
  await expect(
    delegated.getByRole("button", { name: "수정", exact: true }),
  ).toHaveCount(0);
  await expect(
    delegated.getByRole("button", { name: "신고", exact: true }),
  ).toBeInViewport();
  await delegated.getByRole("button", { name: "삭제", exact: true }).click();
  await delegated.getByRole("button", { name: "삭제 확인" }).click();
  await expect(delegated).toHaveCount(0);
  await expect(bubbles(observer, "위임 삭제 대상")).toHaveCount(0);
  await send(observer, "회수 직전 글");
  const stale = bubbles(moderator, "회수 직전 글");
  await stale.getByRole("button", { name: "메시지 작업" }).click();
  await stale.getByRole("button", { name: "삭제", exact: true }).click();
  await setMessagePermission(false);
  await stale.getByRole("button", { name: "삭제 확인" }).click();
  await expect(stale.getByRole("alert")).toContainText("권한이 없어요");
  await expect(bubbles(observer, "회수 직전 글")).toHaveCount(1);
  await moderator.goto(origin + "/index.html");
  await expect(stale).toHaveCount(1);
  await checkReportOnly(stale);
  // PP-41은 같은 서버의 실제 DM 기록을 읽는다. 미연동 PP-42의 상태·코드 응답은 여기에서만 대체한다.
  const dm = await b.context().newPage();
  pages.push(dm);
  dm.setDefaultTimeout(7000);
  await dm.addInitScript(() => {
    if (location.pathname === "/index.html")
      history.replaceState(null, "", "/screens/dm?channel_id=dm_41");
  });
  let status = "FULL";
  let exchanges = 0;
  await dm.route("**/api/v1/room-invites/inv_1/status", (route) =>
    route.fulfill({ json: { status } }),
  );
  await dm.route("**/api/v1/room-invites/inv_1/resolve", (route) => {
    expect(route.request().method()).toBe("POST");
    exchanges++;
    if (exchanges === 1)
      return route.fulfill({ status: 409, json: { code: "ROOM_FULL" } });
    if (exchanges === 2)
      return route.fulfill({ json: { invite_code: "test-participation" } });
    return route.fulfill({
      json: { status: "ACTIVE", invite_code: "test-participation" },
    });
  });
  await dm.route("**/api/v1/invites/test-participation", (route) =>
    route.fulfill({
      json: {
        name: "배그 스쿼드",
        game: "pubg",
        map: null,
        capacity: 4,
        participants: 2,
        langs: ["ko"],
      },
    }),
  );
  await dm.goto(origin + "/index.html");
  await expect(dm.getByText("정원이 찼어요")).toBeVisible();
  await expect(
    dm.getByRole("button", { name: "참여", exact: true }),
  ).toHaveCount(0);
  status = "ACTIVE";
  const refresh = dm.getByRole("button", { name: "다시 확인", exact: true });
  await refresh.click();
  const join = dm.getByRole("button", { name: "참여", exact: true });
  await expect(join).toBeVisible();
  expect(exchanges).toBe(0);
  for (const width of [1440, 320]) {
    await dm.setViewportSize({ width, height: width === 320 ? 720 : 840 });
    await expect(join).toBeInViewport();
    await dm.locator(".web-grid").evaluate(async (el) => {
      await Promise.all(
        el.getAnimations().map((animation) => animation.finished),
      );
    });
    if (width === 320)
      await expect
        .poll(() =>
          dm.locator("main").evaluate((el) => el.getBoundingClientRect().width),
        )
        .toBeGreaterThan(310);
    expect(
      await dm
        .locator(".chat-timeline")
        .evaluate((el) => el.scrollWidth <= el.clientWidth),
    ).toBe(true);
    const invite = dm.getByRole("group", { name: "배그 스쿼드" });
    await expect(invite.getByRole("status")).toHaveText("참여 가능");
    await expect(invite.locator("img")).toHaveAttribute("src", "/pingpong.svg");
    await expect(join).toHaveAccessibleDescription("배그 스쿼드");
    const button = await join.boundingBox();
    const title = await invite.getByText("배그 스쿼드").boundingBox();
    if (width === 320) {
      expect(button.height).toBeGreaterThanOrEqual(44);
      expect(button.y).toBeGreaterThan(title.y + title.height);
    } else {
      expect(button.x).toBeGreaterThan(title.x + title.width);
    }
    if (process.env.PP41_CAPTURE) {
      await invite.locator("img").evaluate((icon) => icon.decode());
      await dm
        .locator(".chat-timeline article")
        .first()
        .screenshot({
          path: process.env.PP41_CAPTURE + "/message-" + width + ".png",
        });
      await dm.screenshot({
        path: process.env.PP41_CAPTURE + "/invite-" + width + ".png",
      });
    }
  }
  await expect(dm.getByRole("button", { name: "멤버 멘션" })).toHaveCount(0);
  const first = await a.context().newPage();
  pages.push(first);
  first.setDefaultTimeout(8000);
  await first.addInitScript(() => {
    if (location.pathname === "/index.html")
      history.replaceState(null, "", "/screens/dm?channel_id=dm_41");
  });
  await first.goto(origin + "/index.html");
  await expect(
    first.getByRole("textbox", { name: "메시지 입력" }),
  ).toBeVisible();
  await first.waitForLoadState("networkidle");
  await send(dm, "같이 시작할까요?");
  await expect(bubbles(first, "같이 시작할까요?")).toHaveCount(1);
  await send(first, "네, 준비됐어요.");
  await expect(bubbles(dm, "네, 준비됐어요.")).toHaveCount(1);
  await dm.goto(origin + "/index.html");
  await expect(bubbles(dm, "같이 시작할까요?")).toHaveCount(1);
  await expect(bubbles(dm, "네, 준비됐어요.")).toHaveCount(1);
  const messageToEdit = bubbles(first, "네, 준비됐어요.");
  const draft = first.getByRole("textbox", { name: "메시지 입력" });
  await draft.fill("작성 중인 새 글");
  const peerMessage = bubbles(first, "같이 시작할까요?");
  const mineButton = messageToEdit.getByRole("button", { name: "메시지 작업" });
  const peerButton = peerMessage.getByRole("button", { name: "메시지 작업" });
  expect((await mineButton.boundingBox()).x).toBe(
    (await peerButton.boundingBox()).x,
  );
  await peerButton.click();
  await expect(
    peerMessage.getByRole("button", { name: "신고", exact: true }),
  ).toBeVisible();
  if (process.env.PP41_SCREENSHOTS)
    await first.screenshot({
      path: process.env.PP41_SCREENSHOTS + "/pp60-report-menu.png",
    });
  await draft.click();
  await mineButton.click();
  await expect(
    peerMessage.getByRole("button", { name: "신고", exact: true }),
  ).toHaveCount(0);
  await expect(
    messageToEdit.getByRole("button", { name: "신고", exact: true }),
  ).toHaveCount(0);
  if (process.env.PP41_SCREENSHOTS)
    await first.screenshot({
      path: process.env.PP41_SCREENSHOTS + "/pp60-menu.png",
    });
  await messageToEdit
    .getByRole("button", { name: "수정", exact: true })
    .click();
  const editor = first.getByRole("textbox", { name: "수정할 메시지" });
  await expect(messageToEdit.locator("p")).toBeHidden();
  await editor.press("Shift+Enter");
  await expect(editor).toHaveValue(/\n/);
  await editor.press("Escape");
  await expect(
    messageToEdit.getByRole("button", { name: "메시지 작업" }),
  ).toBeFocused();
  await expect(messageToEdit.locator("p")).toBeVisible();
  await messageToEdit.getByRole("button", { name: "메시지 작업" }).click();
  await messageToEdit
    .getByRole("button", { name: "수정", exact: true })
    .click();
  await editor.fill("수정한 약속 시간");
  if (process.env.PP41_SCREENSHOTS)
    await first.screenshot({
      path: process.env.PP41_SCREENSHOTS + "/pp60-edit.png",
    });
  await first.setViewportSize({ width: 390, height: 844 });
  await expect(
    first.getByRole("button", { name: "저장", exact: true }),
  ).toBeInViewport();
  if (process.env.PP41_SCREENSHOTS)
    await first.screenshot({
      path: process.env.PP41_SCREENSHOTS + "/pp60-edit-mobile.png",
    });
  await editor.press("Enter");
  await first.setViewportSize({ width: 1280, height: 720 });
  const changed = bubbles(first, "수정한 약속 시간");
  await expect(bubbles(dm, "수정한 약속 시간")).toContainText("수정됨");
  await expect(draft).toHaveValue("작성 중인 새 글");
  // PP-61에서 같은 DM을 보는 두 계정의 반응과 고정 상태를 대조한다.
  const other = bubbles(dm, "수정한 약속 시간");
  await changed.hover();
  await changed.getByRole("button", { name: "반응 추가" }).click();
  await changed.getByRole("button", { name: "👍", exact: true }).click();
  await expect(other.getByRole("button", { name: "👍 1" })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await other.getByRole("button", { name: "👍 1" }).click();
  await expect(changed.getByRole("button", { name: "👍 2" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await changed.getByRole("button", { name: "메시지 작업" }).click();
  await changed.getByRole("button", { name: "고정", exact: true }).click();
  await expect(dm.locator(".pin-text")).toHaveText("수정한 약속 시간");
  await expect(first.locator(".pin-notice")).toHaveCount(1);
  await first.getByRole("button", { name: "고정 메시지", exact: true }).click();
  if (process.env.PP61_SCREENSHOTS)
    await first.screenshot({
      path: process.env.PP61_SCREENSHOTS + "/pins.png",
    });
  await first.locator(".pin-list button").first().click();
  await expect(changed).toHaveAttribute("data-highlight", "true");
  await changed.locator(".reaction-all").click();
  await expect(first.locator(".reaction-dialog li")).toHaveCount(2);
  if (process.env.PP61_SCREENSHOTS)
    await first.screenshot({
      path: process.env.PP61_SCREENSHOTS + "/people.png",
    });
  await first.keyboard.press("Escape");
  await other.getByRole("button", { name: "👍 2" }).click();
  await expect(changed.getByRole("button", { name: "👍 1" })).toBeVisible();
  await changed.getByRole("button", { name: "메시지 작업" }).click();
  await changed.getByRole("button", { name: "고정 해제", exact: true }).click();
  await expect(dm.locator(".pin-text")).toHaveCount(0);
  await expect(dm.locator(".pin-notice")).toContainText("고정 해제됨");
  await changed.getByRole("button", { name: "메시지 작업" }).click();
  await changed.getByRole("button", { name: "고정", exact: true }).click();
  await expect(dm.locator(".pin-text")).toHaveText("수정한 약속 시간");
  await expect(first.locator(".pin-notice")).toHaveCount(2);
  await changed.getByRole("button", { name: "메시지 작업" }).click();
  await changed.getByRole("button", { name: "삭제", exact: true }).click();
  await expect(changed.getByText(/고정이 자동으로 해제/)).toBeVisible();
  await changed.getByRole("button", { name: "삭제 확인" }).click();
  await expect(dm.locator(".pin-text")).toHaveCount(0);
  await expect(first.locator(".pin-notice")).toHaveCount(0);
  await expect(changed).toHaveCount(0);
  await expect(bubbles(dm, "수정한 약속 시간")).toHaveCount(0);
  await join.click();
  await expect(dm.getByText("정원이 찼어요")).toBeVisible();
  await refresh.click();
  await join.click();
  await expect(dm.getByText("초대를 확인하지 못했어요")).toBeVisible();
  await expect(dm).toHaveURL(origin + "/screens/dm?channel_id=dm_41");
  await refresh.click();
  await join.click();
  await expect(dm).toHaveURL(origin + "/rooms/join");
  await expect(dm.getByRole("button", { name: "임시방 입장" })).toBeVisible();
  expect(exchanges).toBe(3);
  expect(await dm.evaluate(() => JSON.stringify(history.state))).not.toContain(
    "test-participation",
  );
} catch (e) {
  if (process.env.PP61_SCREENSHOTS)
    await pages
      .at(-1)
      ?.screenshot({ path: process.env.PP61_SCREENSHOTS + "/failure.png" });
  for (const page of pages)
    console.log(
      "상태",
      await page.evaluate(() => ({
        screen: location.pathname,
        hasChat: !!document.querySelector(".channel-chat"),
        messages: document.querySelectorAll("article").length,
        popups: window.alerts?.length,
        failed: !!document.querySelector("[role=alert]"),
      })),
    );
  throw e;
} finally {
  await browser.close();
}
