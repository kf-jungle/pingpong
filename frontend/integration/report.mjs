// ReportBrowserTests가 만든 로컬 서버와 일회용 시험 회원만 사용한다.
import { chromium, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const origin = "http://127.0.0.1:" + Number(process.env.TEST_PORT);
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
});
try {
  const context = await browser.newContext({
    locale: "ko-KR",
    viewport: { width: 1280, height: 860 },
  });
  await context.addCookies([
    { url: origin, name: "SESSION", value: process.env.TEST_REPORTER },
  ]);
  const page = await context.newPage();
  page.setDefaultTimeout(8500);
  const dialog = page.getByRole("dialog");
  const capture = async (name) => {
    if (process.env.PP119_SCREENSHOTS) {
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({
        path: join(process.env.PP119_SCREENSHOTS, name + ".png"),
      });
    }
  };
  await page.addInitScript(() => {
    if (
      location.pathname === "/index.html" &&
      location.hash.startsWith("#/screens/")
    )
      history.replaceState(null, "", location.hash.slice(1));
  });
  const open = (path) => page.goto(origin + "/index.html#" + path);
  const button = (name) => dialog.getByRole("button", { name, exact: true });
  const messages = page
    .getByRole("article")
    .filter({ has: page.getByText("하늘", { exact: true }) });
  async function reportMessage(message = messages) {
    await message.getByRole("button", { name: "메시지 작업" }).click();
    await message.getByRole("button", { name: "신고", exact: true }).click();
  }
  const send = async (
    reason,
    fixture,
    { duplicate = false, messageId, reporter } = {},
  ) => {
    const before = page.url();
    await dialog.getByRole("radio", { name: reason, exact: true }).check();
    if (!duplicate)
      await capture(
        (messageId === "m_3" ? "invite" : fixture) +
          "-" +
          page.viewportSize().width,
      );
    const pending = page.waitForResponse(
      (r) =>
        r.url() === origin + "/api/v1/reports" &&
        r.request().method() === "POST",
    );
    await button("신고하기").click();
    const response = await pending;
    expect(response.status()).toBe(duplicate ? 409 : 201);
    const body = JSON.parse(
      readFileSync("../contracts/report/" + fixture + ".request.json", "utf8"),
    );
    if (messageId) body.target_id = messageId;
    if (reporter) body.expected_user_id = reporter;
    expect(response.request().postDataJSON()).toEqual(body);
    if (duplicate) {
      await expect(dialog.getByRole("alert")).toContainText(
        "이미 신고한 메시지",
      );
      await capture("duplicate");
      await button("취소").click();
    } else {
      await expect(dialog.getByRole("status")).toContainText(
        "신고가 접수됐어요",
      );
      await button("확인").click();
    }
    await expect(dialog).toHaveCount(0);
    expect(page.url()).toBe(before);
  };
  await open("/screens/channel-text?server_id=s_1&channel_id=c_1");
  await reportMessage();
  await send("도배 및 광고", "message");
  await reportMessage();
  await send("도배 및 광고", "message", { duplicate: true });
  await reportMessage();
  await button("작성자").click();
  await send("괴롭힘 및 따돌림", "author");
  await page.getByTitle("서버 전환").click();
  await page.getByRole("button", { name: "서버 신고" }).click();
  await send("불법 행위", "server");
  for (const path of ["/screens/members?server_id=s_1", "/screens/friends"]) {
    await open(path);
    await page.getByRole("button", { name: /하늘.*계정 신고/ }).click();
    await expect(dialog.getByText(/하늘/)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
  }
  await open("/screens/report");
  await expect(page.getByText(/깃발/)).toBeVisible();
  await capture("after-prod");
  await expect(page.getByRole("button", { name: "신고하기" })).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("about:blank");
  await open("/screens/dm?channel_id=dm_1");
  await reportMessage(messages.first());
  await send("도배 및 광고", "message", { messageId: "m_2" });
  await reportMessage(messages.last());
  await expect(dialog.getByText(/초대 시험방/)).toBeVisible();
  await expect(dialog.getByText(/자동.*저장/)).toBeVisible();
  await send("도배 및 광고", "message", { messageId: "m_3" });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);

  // 첫 탭의 실제 회원 조회는 완료시키고, 신고 요청이 브라우저에서 나가기 직전에 멈춘다.
  await open("/screens/channel-text?server_id=s_1&channel_id=c_1");
  await reportMessage();
  await button("작성자").click();
  await dialog.getByRole("radio", { name: "협박 및 위협" }).check();
  await dialog.getByRole("textbox").fill("계정 전환 전 시험 설명");
  const other = await context.newPage();
  await other.goto(origin + "/api/v1/me");
  await page.evaluate(() => {
    const original = window.fetch;
    window.fetch = async (url, init) => {
      if (url === "/api/v1/reports" && init?.method === "POST") {
        window.fetch = original;
        await new Promise((resolve) => {
          window.resumeReport = resolve;
        });
      }
      return original(url, init);
    };
  });
  const checked = page.waitForResponse(origin + "/api/v1/me");
  await button("신고하기").click();
  expect((await (await checked).json()).user_id).toBe("u_1");
  await page.waitForFunction(() => typeof window.resumeReport === "function");

  const switched = await other.evaluate(async (password) => {
    const logout = await fetch("/api/v1/auth/logout", { method: "POST" });
    const login = await fetch("/api/v1/auth/password/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "other@example.com", password }),
    });
    const me = await fetch("/api/v1/me");
    return [logout.status, login.status, (await me.json()).user_id];
  }, process.env.TEST_OTHER_PASSWORD);
  expect(switched).toEqual([204, 200, "u_3"]);

  const pending = page.waitForResponse(origin + "/api/v1/reports");
  await page.evaluate(() => window.resumeReport());
  const rejected = await pending;
  expect(rejected.status()).toBe(403);
  expect(rejected.request().postDataJSON().expected_user_id).toBe("u_1");
  expect((await rejected.json()).code).toBe("FORBIDDEN");
  await expect(dialog.getByRole("alert")).toContainText("계정이 변경");
  await expect(button("신고하기")).toHaveCount(0);
  await capture("account-changed");

  // 두 번째 탭에서 로그인 API만 호출해 storage 이벤트가 없는 경우도 확인한다.
  const refresh = page.waitForResponse(origin + "/api/v1/me");
  await button("확인").click();
  await expect(dialog).toHaveCount(0);
  expect((await (await refresh).json()).user_id).toBe("u_3");
  await reportMessage();
  await button("작성자").click();
  await expect(dialog.getByRole("radio", { checked: true })).toHaveCount(0);
  await expect(dialog.getByRole("textbox")).toHaveValue("");
  await send("괴롭힘 및 따돌림", "author", { reporter: "u_3" });
} finally {
  await browser.close();
}
