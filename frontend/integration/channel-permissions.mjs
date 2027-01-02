// ChannelPermissionApiTests의 격리된 Spring 서버와 실제 세션만 사용한다.
import { readFile } from "node:fs/promises";
import { chromium, expect } from "@playwright/test";

const origin = "http://127.0.0.1:" + process.env.TEST_PORT;
const channel = origin + "/api/v1/channels/c_104";
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
});

async function session(cookie) {
  const context = await browser.newContext({ locale: "ko-KR" });
  await context.addCookies([{ url: origin, name: "SESSION", value: cookie }]);
  context.setDefaultTimeout(8000);
  return context;
}

const button = (page, name) => page.getByRole("button", { name, exact: true });
const choice = (page, action, name) =>
  button(page.getByRole("group", { name: action }), name);
const privacy = (page) => page.getByRole("switch", { name: "비공개 채널" });
const phone = { width: 390, height: 844 };

async function open(owner, notice = false, viewport) {
  const page = await owner.newPage();
  if (viewport) await page.setViewportSize(viewport);
  const id = notice ? "notice_104" : "c_104";
  const screen = notice ? "channel-notice" : "channel-text";
  const query = "?server_id=s_104&channel_id=" + id;
  // Spring 정적 리소스에는 SPA의 주소 대체 처리가 없다.
  await page.addInitScript(
    (path) => {
      if (location.pathname === "/index.html")
        history.replaceState(null, "", path);
    },
    "/screens/" + screen + query,
  );
  await page.goto(origin + "/index.html");
  await page
    .getByRole("link", { name: notice ? "공지 권한 설정" : "일반 권한 설정" })
    .click();
  await expect(page).toHaveURL(origin + "/screens/channel-settings" + query);
  await expect(privacy(page)).toBeVisible();
  return page;
}

async function checkPhone(page) {
  // 사이드바가 접힌 뒤 편집 영역이 테두리를 제외한 화면 전체를 차지해야 한다.
  await expect(page.locator(".sy-fold > .web-grid")).toBeVisible();
  await expect
    .poll(() =>
      page.locator(".permission-panel").evaluate((panel) => {
        const { left, right } = panel.getBoundingClientRect();
        return Math.min(right, innerWidth) - Math.max(left, 0);
      }),
    )
    .toBeGreaterThanOrEqual(phone.width - 2);
  await expect(button(page, "변경 저장")).toBeInViewport({ ratio: 1 });
}

async function save(page, operation = "replace", status = 200) {
  const pending = page.waitForResponse(
    (res) =>
      res.url().endsWith("/permissions") && res.request().method() === "PUT",
  );
  await button(page, "변경 저장").click();
  const response = await pending;
  expect(response.status()).toBe(status);
  expect(response.request().postDataJSON().operation).toBe(operation);
  if (status === 200)
    await expect(page.getByText("채널 권한을 저장했습니다.")).toBeVisible();
  return response.json();
}

async function send(context, id) {
  const response = await context.request.post(channel + "/messages", {
    data: { text: "권한 확인", client_message_id: id },
  });
  return response.status();
}

try {
  const owner = await session(process.env.TEST_OWNER);
  const member = await session(process.env.TEST_MEMBER);
  const admin = await session(process.env.TEST_ADMIN);
  const page = await open(owner);
  const stale = await open(owner);
  expect((await member.request.get(channel + "/permissions")).status()).toBe(
    403,
  );

  // 첫 개인 예외가 다른 사람의 기본 권한까지 없애면 안 된다.
  await button(page, "멤버#0105 개인").click();
  await choice(page, "메시지 쓰기", "거부").click();
  await save(page);
  expect((await member.request.get(channel + "/messages")).status()).toBe(200);
  expect(await send(member, "after-denial")).toBe(403);
  expect(await send(admin, "unaffected")).toBe(201);

  // 뒤늦게 저장한 창은 최신 설정을 읽어야만 다시 저장할 수 있다.
  await button(stale, "관리자 기본 역할").click();
  await choice(stale, "채널 읽기", "거부").click();
  expect((await save(stale, "replace", 409)).code).toBe(
    "CHANNEL_PERMISSIONS_CHANGED",
  );
  await button(stale, "다시 불러오기").click();
  await button(stale, "멤버#0105 개인").click();
  await expect(choice(stale, "메시지 쓰기", "거부")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await button(stale, "초기화").click();
  const reset = await save(stale, "reset");
  expect(reset.configured).toBe(false);
  expect(await send(member, "after-reset")).toBe(201);

  // 계약 예시에 있는 규칙을 화면에서 만들고 서버의 정렬된 결과까지 비교한다.
  await privacy(stale).click();
  for (const target of ["관리자 기본 역할", "연습 역할"]) {
    await button(stale, target).click();
    await choice(stale, "채널 읽기", "허용").click();
  }
  await button(stale, "멤버#0105 개인").click();
  await choice(stale, "메시지 쓰기", "거부").click();
  const fixture = await readFile(
    new URL(
      "../../contracts/server/channel-permissions.response.json",
      import.meta.url,
    ),
    "utf8",
  );
  const expected = JSON.parse(fixture);
  // 비공개 전환은 기존 예시의 관리자와 역할 사이에 모두 읽기 거부를 명시한다.
  expected.rules.splice(1, 0, {
    action: "read",
    audience: "everyone",
    target_id: null,
    allowed: false,
  });
  const saved = await save(stale);
  expect(saved).toEqual({
    ...expected,
    version: expect.stringMatching(/^[0-9a-f]{64}$/),
  });
  expect(saved.version).not.toBe(expected.version);
  expect(saved.version).not.toBe(reset.version);
  const reloaded = await owner.request.get(channel + "/permissions");
  expect(reloaded.status()).toBe(200);
  expect(await reloaded.json()).toEqual(saved);
  for (const context of [member, admin])
    expect((await context.request.get(channel + "/messages")).status()).toBe(
      200,
    );

  await button(stale, "관리자 기본 역할").click();
  for (const viewport of [{ width: 1440, height: 900 }, phone]) {
    await stale.setViewportSize(viewport);
    if (viewport === phone) await checkPhone(stale);
    if (process.env.PP104_CAPTURE) {
      await expect(stale.locator(".pp-alert .notify-preview")).toBeHidden({
        timeout: 8000,
      });
      await expect
        .poll(() =>
          stale
            .locator(".web-grid")
            .evaluate((grid) => grid.getAnimations().length),
        )
        .toBe(0);
      await stale.screenshot({
        path:
          process.env.PP104_CAPTURE + "/permissions-" + viewport.width + ".png",
      });
    }
  }
  await button(stale, "초기화").click();
  expect(await save(stale, "reset")).toMatchObject({
    configured: true,
    is_private: true,
    rules: [],
  });
  await expect(privacy(stale)).toHaveAttribute("aria-checked", "true");
  for (const context of [member, admin])
    expect((await context.request.get(channel + "/messages")).status()).toBe(
      403,
    );

  // 처음부터 좁은 화면에서 진입해도 공지 권한을 저장할 수 있어야 한다.
  const notice = await open(owner, true, phone);
  await checkPhone(notice);
  await button(notice, "모두 서버 멤버").click();
  await expect(choice(notice, "채널 읽기", "허용")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(choice(notice, "메시지 쓰기", "상속")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await button(notice, "관리자 기본 역할").click();
  await choice(notice, "메시지 쓰기", "허용").click();
  expect((await save(notice)).channel_id).toBe("notice_104");
} finally {
  await browser.close();
}
