// 두 계정과 실제 메시지 서버를 사용한다. 외부 페이지 응답만 테스트에서 고정한다.
import { chromium, expect } from "@playwright/test";
const origin = "http://127.0.0.1:" + process.env.TEST_PORT;
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
});
async function open(cookie) {
  const context = await browser.newContext({ locale: "ko-KR" });
  await context.addCookies([{ url: origin, name: "SESSION", value: cookie }]);
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  await page.addInitScript(() => {
    if (location.pathname === "/index.html")
      history.replaceState(
        null,
        "",
        "/screens/channel-text?server_id=s_41&channel_id=c_41",
      );
  });
  await page.goto(origin + "/index.html");
  await expect(page.getByLabel("메시지 입력")).toBeVisible();
  await page.waitForLoadState("networkidle");
  return page;
}
async function send(page, text) {
  const input = page.getByLabel("메시지 입력");
  await input.fill(text);
  await input.press("Enter");
  await expect(input).toHaveValue("");
}
const bubbles = (page, text) =>
  page.getByRole("article").filter({ hasText: text });
try {
  const first = await open(process.env.TEST_A);
  const peer = await open(process.env.TEST_B);
  const choose = first.getByRole("button", { name: "GIF와 스티커" });
  const capture = async (name) => {
    if (process.env.PP112_SCREENS)
      await first.screenshot({
        path: process.env.PP112_SCREENS + "/" + name + ".png",
      });
  };
  await choose.click();
  const later = first.getByRole("button", { name: "나중에", exact: true });
  if (await later.isVisible()) {
    await later.click();
    await choose.click();
  }
  const search = first.getByRole("textbox", { name: "GIF 검색" });
  await search.fill("일치하지않음");
  await expect(first.getByText("검색 결과가 없어요.")).toBeVisible();
  await search.fill("");
  const clap = first.getByRole("button", { name: "박수 GIF" });
  await expect(clap).toBeVisible();
  await first
    .locator(".chat-media-grid img")
    .evaluateAll((icons) => Promise.all(icons.map((i) => i.decode())));
  await capture("gif");
  await clap.click();
  await first.getByRole("textbox", { name: "메시지 입력" }).press("Enter");
  await expect(peer.getByRole("img", { name: "박수 GIF" })).toBeVisible();
  await first.setViewportSize({ width: 390, height: 760 });
  await choose.click();
  await first.getByRole("button", { name: "스티커", exact: true }).click();
  const trophy = first.getByRole("button", { name: "우승 스티커" });
  await expect(trophy).toBeVisible();
  await first
    .locator(".chat-media-grid img")
    .evaluateAll((icons) => Promise.all(icons.map((i) => i.decode())));
  await capture("narrow");
  await trophy.click();
  await send(first, "오늘 첫 우승!");
  await expect(peer.getByRole("img", { name: "우승 스티커" })).toBeVisible();
  await first.setViewportSize({ width: 1280, height: 720 });
  const video = "https://youtu.be/abcdefghijk?si=a123&t=20";
  await send(first, video);
  const original = peer.getByRole("link", { name: video, exact: true });
  await expect(original).toHaveAttribute("href", video);
  await send(first, "https://store.steampowered.com/app/620/");
  await expect(peer.getByRole("link", { name: /Portal 2/ })).toBeVisible();
  await expect(bubbles(peer, "Portal 2")).not.toContainText("수정됨");
  await capture("sent");

  await expect(bubbles(peer, video).locator(".chat-preview")).toHaveCount(0);
  await peer.goto(origin + "/index.html");
  await expect(original).toHaveAttribute("href", video);
  await expect(bubbles(peer, video).locator(".chat-preview")).toHaveCount(0);
  await expect(peer.getByRole("link", { name: /Portal 2/ })).toBeVisible();
  await expect(peer.getByRole("img", { name: "우승 스티커" })).toBeVisible();
  await expect(peer.getByRole("img", { name: "박수 GIF" })).toBeVisible();
} finally {
  await browser.close();
}
