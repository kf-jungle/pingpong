import { expect, test } from "@playwright/test";
test("전체 화면을 열고 뒤로 이동할 수 있다", async ({ page }) => {
  test.setTimeout(100000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.name));
  await page.goto("/dev/screens");
  const links = page.locator(".dev-row");
  await expect(links).toHaveCount(143);
  for (const link of await links.evaluateAll((items) =>
    items.map((a) => a.getAttribute("href")),
  )) {
    await page
      .locator('a[href="' + link + '"]')
      .first()
      .evaluate((a: HTMLAnchorElement) => a.click());
    await page.waitForFunction(
      () => document.querySelector(".sc")?.childElementCount,
    );
    await page.goBack();
    await page.waitForFunction(
      () => document.querySelectorAll(".dev-row").length === 143,
    );
  }
  expect(errors).toEqual([]);
});
test("음성방 자막과 번역 재생 설정을 따로 변경하고 새 채팅방에서도 통화를 유지한다", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "원음", exact: true }).click();
  await expect(page.locator('[data-track="translated"]')).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await page.locator(".sy-head [data-cc]").click();
  await expect(page.locator(".sy-log")).toBeHidden();
  await page.locator(".sy-head [data-cc]").click();
  await expect(page.locator(".sy-log")).toBeVisible();
  await page.getByRole("button", { name: "채팅 채널 추가" }).click();
  await page.locator('[name="channel"]').fill("작전 공유");
  await page.getByRole("button", { name: "채팅방 만들기" }).click();
  await expect(page.locator(".sy-mini")).toContainText("로비");
  const field = page.locator(".cb input");
  await field.fill("한 판 더");
  await field.press("Enter");
  await expect(page.locator(".my-message")).toContainText("한 판 더");
  await page.locator(".sy-back").click();
  await expect(page.locator('[data-track="original"]')).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});
test("파티 생성과 해제 시 두 목록의 인원이 일치한다", async ({ page }) => {
  await page.goto("/");
  await page.locator('.party-summary [data-go="party-confirm"]').click();
  await page.locator('[name="room"]').fill("연습 듀오");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "파티 만들기" })
    .click();
  await page.getByRole("button", { name: "서버로 이동" }).click();
  await expect(page.locator(".server-party")).toHaveCount(3);
  await page.locator(".expand-list").click();
  await expect(page.locator(".party-brief")).toHaveCount(3);
  await page.locator(".corner-leave").click();
  await expect(page.locator(".party-brief")).toHaveCount(2);
});
test("오른쪽 아래 AI에서 바꾼 음량이 팀원 설정에 반영된다", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator(".pp-launch").click();
  await page.locator(".assistant-panel input").fill("/음량 Alex 70");
  await page.locator(".assistant-panel input").press("Enter");
  await expect(page.locator(".assistant-chat")).toContainText("70%");
  await page.keyboard.press("Escape");
  await page.locator(".sy-person").first().click({ button: "right" });
  await page.getByRole("menuitem", { name: /음량/ }).click();
  await expect(page.locator(".member-card output")).toHaveText("70%");
});
test("오류가 난 파티 코드를 다시 입력한 후 게스트 점검을 거쳐 입장한다", async ({
  page,
}) => {
  await page.goto("/screens/code");
  await page.locator("[data-code]").fill("123456");
  await page.getByRole("button", { name: "서버 입장" }).click();
  await expect(page).toHaveURL(/code-error$/);
  await page.locator("[data-code]").fill("012345");
  await page.getByRole("button", { name: "서버 입장" }).click();
  await expect(page.locator(".x-gp")).toContainText("3/4");
  await page.locator("[data-enter-server]").click();
  await page.locator('[data-pp="guest-ready"]').click();
  await expect(page.locator(".sy-head")).toContainText("스쿼드 1");
});

test("전원이 동의해야만 기록 중으로 바뀌고 동의를 철회하면 중단한다", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator(".sy-head [data-pp=records]").click();
  await page.locator("[data-confirm]").click();
  await page.locator('[data-pp="agree:me"]').click();
  await expect(page).toHaveURL(/rec-alex$/);
  await page.locator('[data-pp="agree:alex"]').click();
  await expect(page).toHaveURL(/rec-live$/);
  await page.locator('[data-pp="withdraw:me"]').click();
  await expect(page).toHaveURL(/rec-refuse$/);
});

test("한국어 용어 추가와 검색, 삭제가 한 목록에 반영된다", async ({ page }) => {
  await page.goto("/");
  await page.locator(".sy-head [data-ui=terms]").click();
  await page.locator(".pa-bottom button").click();
  await page.locator('[name="term"]').fill("연습장");
  await page.locator('[name="meaning"]').fill("서쪽 창고");
  await page.locator("[data-confirm]").click();
  await page.locator(".pa-search input").fill("서쪽 창고");
  await expect(page.locator(".pa-words")).toContainText("연습장");
  await page.getByRole("button", { name: "연습장 삭제" }).click();
  await expect(page.locator(".pa-words")).not.toContainText("연습장");
});
