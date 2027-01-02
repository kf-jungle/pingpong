import { chromium, expect } from "@playwright/test";
import { mkdir } from "node:fs/promises";
const origin = "http://127.0.0.1:" + process.env.TEST_PORT;
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
});
const dir = "../backend/build/pp113";
await mkdir(dir, { recursive: true });
async function open(cookie, timezoneId, baseline) {
  const ctx = await browser.newContext({
    locale: "ko-KR",
    timezoneId,
    viewport: { width: 1360, height: 850 },
  });
  await ctx.addCookies([{ url: origin, name: "SESSION", value: cookie }]);
  const page = await ctx.newPage();
  if (baseline) {
    await page.route(/\/(index\.html|assets\/[a-z0-9._-]+)$/i, (route) => {
      const file = new URL(route.request().url()).pathname;
      return route.fulfill({ path: baseline + file });
    });
  }
  page.on("pageerror", (e) => console.log(e.message));
  page.setDefaultTimeout(8000);
  await page.addInitScript(() =>
    history.replaceState(null, "", "/screens/channel-text?channel_id=c_41"),
  );
  await page.goto(origin + "/index.html");
  await expect(
    page.getByRole("textbox", { name: "메시지 입력" }),
  ).toBeVisible();
  return page;
}
const button = (p, name) => p.getByRole("button", { name, exact: true });
let page;
try {
  if (process.env.PP113_BASELINE) {
    const before = await open(
      process.env.TEST_A,
      "Asia/Seoul",
      process.env.PP113_BASELINE,
    );
    await expect(before.getByText("연습 경기 52회차")).toBeVisible();
    await before.screenshot({ path: dir + "/before.png" });
    await before.close();
  }
  page = await open(process.env.TEST_A, "Asia/Seoul");
  const peer = await open(process.env.TEST_B, "America/Los_Angeles");
  await page.getByLabel("메시지 입력", { exact: true }).fill("연습 경기 일정");
  await page.screenshot({ path: dir + "/after.png" });
  await button(page, "예약 전송").click();
  await expect(button(page, "스티커")).toHaveCount(0);
  const period = page.getByLabel("오전 또는 오후");
  const hour = page.getByLabel("시", { exact: true });
  const minute = page.getByLabel("분", { exact: true });
  await page.getByLabel("발송 날짜").selectOption({ index: 0 });
  await period.selectOption("0");
  await hour.selectOption("12");
  await minute.selectOption("0");
  await button(page, "예약하기").click();
  await expect(page.getByText(/미래 시각/)).toBeVisible();
  await button(page, "내일 오전 9시").click();
  await expect(page.getByText(/미래 시각/)).toHaveCount(0);
  await expect(hour).toHaveValue("9");
  await period.selectOption("12");
  await hour.selectOption("7");
  await minute.selectOption("37");
  await expect(button(page, "GIF")).toHaveCount(0);
  await page.screenshot({ path: dir + "/schedule.png" });
  await page.route("**/api/v1/files", (route) =>
    route.fulfill({ status: 501, json: { code: "NOT_IMPLEMENTED" } }),
  );
  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser"),
    button(page, "파일 첨부").click(),
  ]);
  await expect(page.getByRole("group", { name: "첨부 선택" })).toHaveCount(0);
  await chooser.setFiles("public/pingpong.svg");
  await expect(button(page, "실패한 첨부 제외")).toBeVisible();
  await expect(button(page, "예약하기")).toBeDisabled();
  await button(page, "실패한 첨부 제외").click();
  await button(page, "예약하기").click();
  await expect(page.getByText("예약했어요", { exact: false })).toBeVisible();
  await expect(peer.getByText("연습 경기 일정")).toHaveCount(0);
  await button(page, "내 예약").click();
  await button(page, "수정").click();
  await expect(period).toHaveValue("12");
  await expect(hour).toHaveValue("7");
  await expect(minute).toHaveValue("37");
  await hour.selectOption("12");
  await minute.selectOption("5");
  await page
    .getByLabel("예약 메시지", { exact: true })
    .fill("수정된 경기 일정");
  await button(page, "수정 저장").click();
  await expect(page.getByText("수정된 경기 일정")).toBeVisible();
  await expect(page.locator("dialog section")).toContainText("오후 12:05");
  await button(page, "예약 취소").click();
  await button(page, "취소 확정").click();
  await expect(page.getByText("대기 중인 예약이 없어요.")).toBeVisible();
  await page.keyboard.press("Escape");
  await button(page, "메시지 검색").click();
  await page.getByRole("searchbox").fill("작전");
  await button(page, "검색").click();
  const hit = page.locator(".plan-hits button").first();
  await expect(hit).toContainText("작전");
  await page.screenshot({ path: dir + "/search.png" });
  await hit.click();
  await expect(page.locator("[data-found]")).toContainText("strategy");
  await button(page, "최신 글로").click();
  await expect(page.locator("[data-found]")).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 790 });
  await button(page, "예약 전송").click();
  await page.screenshot({ path: dir + "/narrow.png" });
  await expect(page.locator("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  const sent = await page.request.post(
    origin + "/api/v1/channels/c_41/scheduled-messages",
    {
      data: {
        request_id: crypto.randomUUID(),
        text: "예약 발송 확인",
        file_ids: ["gif_bounce"],
        send_at: new Date(Date.now() + 3000).toISOString(),
      },
    },
  );
  expect(sent.status()).toBe(200);
  await page.close();
  await expect(peer.getByText("예약 발송 확인", { exact: true })).toHaveCount(
    1,
    { timeout: 10000 },
  );
  await expect(peer.getByAltText("통통 GIF")).toBeVisible();
  await peer.screenshot({ path: dir + "/delivered.png" });
  await peer.goto(origin + "/index.html");
  await expect(peer.getByText("예약 발송 확인", { exact: true })).toHaveCount(
    1,
  );
} catch (e) {
  if (page && !page.isClosed())
    await page.screenshot({ path: dir + "/error.png" });
  throw e;
} finally {
  await browser.close();
}
