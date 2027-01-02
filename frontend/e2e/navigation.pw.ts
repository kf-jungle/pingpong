import { test, expect, type Page } from "@playwright/test";
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true }).first();

test("AI 명령어를 같은 창에서 선택하고 전송 전까지 실행하지 않는다", async ({
  page,
}) => {
  await page.goto("/screens/room-chat");
  await button(page, "PingPong AI 열기").click();
  const panel = page.locator(".assistant-panel");
  const input = panel.getByRole("textbox");
  await input.fill("작성 중");
  await button(page, "명령어 보기").click();
  await expect(panel.locator(".command-items button")).toHaveCount(11);
  await page.keyboard.press("Escape");
  await expect(input).toHaveValue("작성 중");
  await button(page, "명령어 보기").click();
  await panel.getByText("/음량 Alex 70", { exact: true }).click();
  await expect(input).toHaveValue("/음량 Alex 70");
  await expect(input).toBeFocused();
  await expect(page).toHaveURL(/room-chat$/);
  await panel.getByRole("button", { name: "AI 설정" }).click();
  await button(page, "명령어 보기").click();
  await expect(panel.locator(".command-items button")).toHaveCount(11);
  await expect(page).toHaveURL(/set-agent$/);
  await button(page, "AI 채팅 닫기").click();
  await button(page, "설정 닫기").click();
  await expect(page).toHaveURL(/room-chat$/);
  await expect(input).toHaveValue("/음량 Alex 70");
});
test("채팅창별 명령어 목록은 해당 입력창에만 값을 넣는다", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  for (const id of [
    "channel-text",
    "chat-casual",
    "dm",
    "dm-group",
    "room-chat",
    "thread",
  ]) {
    await page.goto("/screens/" + id);
    const input = page.locator('input[name="message"]').last();
    await input.fill("/");
    const list = page.getByRole("group", { name: "슬래시 명령어" });
    await expect(list).toBeInViewport({ ratio: 0.98 });
    await expect(list.locator(".command-items button")).toHaveCount(11);
    await input.fill("/음소");
    await list
      .getByText("/음소거 Alex", { exact: true })
      .click({ timeout: 3500 });
    await expect(input).toHaveValue("/음소거 Alex");
    await expect(input).toBeFocused();
    await expect(list).toBeHidden();
    await expect(page).toHaveURL(new RegExp("/" + id + "$"));
    await expect(page.locator(".assistant-panel")).toHaveCount(0);
  }
});
test("공지에서 잡담으로 이동하고 서버 설정의 다른 탭을 닫아도 잡담을 유지한다", async ({
  page,
}) => {
  await page.goto("/screens/channel-notice");
  await button(page, "잡담으로 가기").click();
  await expect(page).toHaveURL(/chat-casual$/);
  await button(page, "서버 설정").click();
  await expect(page).toHaveURL(/server-options$/);
  await button(page, "역할").click();
  await button(page, "서버 설정 닫기").click();
  await expect(page).toHaveURL(/chat-casual$/);
  await expect(page.locator(".ph-t h1")).toHaveText("잡담");
});
test("DM 검색, 예약 및 화면 공유를 취소할 때 대화와 입력값을 유지한다", async ({
  page,
}) => {
  await page.goto("/screens/dm");
  const input = page.locator('input[name="message"]');
  await input.fill("보내기 전");
  for (const [open, close] of [
    ["이 대화에서 검색", "검색 닫기"],
    ["예약 전송", "취소"],
    ["화면 공유", "취소"],
  ]) {
    await button(page, open).click();
    await button(page, close).click();
    await expect(page).toHaveURL(/\/dm$/);
    await expect(input).toHaveValue("보내기 전");
  }
});
test("기기 설정과 채널, 파티 생성에서 빠져나오면 원래 음성방 채팅을 유지한다", async ({
  page,
}) => {
  await page.goto("/screens/room-chat");
  for (const [open, close] of [
    ["설정", "설정 닫기"],
    ["음성 채널 추가", "취소"],
    ["파티 만들기", "취소"],
  ]) {
    await button(page, open).click();
    await button(page, close).click();
    await expect(page).toHaveURL(/room-chat$/);
  }
});

test("친구별 DM을 분리하고 영상, 음성 및 방 채팅에서 동일한 상대를 유지한다", async ({
  page,
}) => {
  await page.goto("/screens/friends");
  await button(page, "Mia 더 보기").click();
  await page.getByRole("menuitem", { name: "메시지 보내기" }).click();
  await expect(page.locator(".ph-t h1")).toHaveText("Mia");
  const message = page.locator('input[name="message"]');
  await message.fill("미아 개인 메시지");
  await message.press("Enter");
  await button(page, "영상 통화").click();
  await expect(page.locator(".sy-head h1")).toHaveText("Mia");
  await button(page, "자막 끄기").click();
  await expect(page).toHaveURL(/video$/);
  await button(page, "영상 끄기").click();
  await expect(page).toHaveURL(/dm-call$/);
  await button(page, "자막 켜기").click();
  await button(page, "방 채팅").click();
  await expect(page.locator(".private-chat")).toContainText("미아 개인 메시지");
  await button(page, "채팅 닫기").click();
  await page.locator('[data-peer="alex"]').first().click();
  await expect(page.locator(".ph-t h1")).toHaveText("Alex");
  await expect(page.locator(".feed-scroll")).not.toContainText(
    "미아 개인 메시지",
  );
});
test("첨부 취소와 재시도는 파일에만 적용되고 닫으면 DM으로 돌아간다", async ({
  page,
}) => {
  await page.goto("/screens/dm");
  await button(page, "파일 첨부").click();
  await page
    .locator("[data-file]")
    .filter({ hasText: "탄도계산표" })
    .getByText("취소")
    .click();
  await expect(page.getByText("탄도계산표.xlsx")).toHaveCount(0);
  await button(page, "다시 올리기").click();
  await expect(
    page.locator("[data-file]").filter({ hasText: "연습기록" }),
  ).toContainText("업로드 완료");
  await expect(page).toHaveURL(/\/dm$/);
  await button(page, "첨부 닫기").click();
  await expect(page).toHaveURL(/\/dm$/);
});
test("메시지 번역 고치기는 선택한 번역만 편집한다", async ({ page }) => {
  await page.goto("/screens/chat-casual");
  const row = page
    .locator("[data-post-id]")
    .filter({ has: page.locator("[data-translate-post]") })
    .first();
  await row.hover();
  await row.getByText("번역 고치기").click();
  const dialog = page.getByRole("dialog", { name: "번역 고치기" });
  await dialog.getByRole("textbox").fill("수정한 번역");
  await dialog.getByText("저장").click();
  await expect(row.locator(".rev-main")).toHaveText("수정한 번역");
  await expect(page).toHaveURL(/chat-casual$/);
});
test("통역 설정의 자막 스위치와 시청자 목록에서 엉뚱한 통화로 이동하지 않는다", async ({
  page,
}) => {
  await page.goto("/screens/set-translate");
  const cc = page.getByRole("switch", { name: "자막 보기" });
  await cc.click();
  await expect(cc).not.toBeChecked();
  await expect(page).toHaveURL(/set-translate$/);
  await page.goto("/screens/dm");
  await button(page, "화면 공유").click();
  await button(page, "방송 시작").click();
  await button(page, "시청자 목록").click();
  await page.locator(".dlg-h").getByRole("button", { name: "닫기" }).click();
  await expect(page).toHaveURL(/watch$/);
  await button(page, "공유 종료").click();
  await expect(page).toHaveURL(/\/dm$/);
});
test("예외 상황 화면은 선택한 오류로 이동한다", async ({ page }) => {
  await page.goto("/screens/scenario");
  await expect(page.locator("[name=scenario] option")).toHaveCount(15);
  const choices = await page
    .locator("[name=scenario] option")
    .evaluateAll((nodes) =>
      nodes.map((n) => n.getAttribute("value")).filter(Boolean),
    );
  for (const choice of choices) {
    await page.locator("[name=scenario]").selectOption(choice!);
    await button(page, "화면 열기").click();
    await expect(page).toHaveURL(new RegExp("/error-" + choice + "$"));
    await page.goBack();
  }
});

test("통역 설정에서 자막을 꺼도 음성방 채팅과 입력 내용은 유지한다", async ({
  page,
}) => {
  await page.goto("/screens/room-chat");
  await page.locator(".rev-sidechat input").fill("다음 판");
  await page.locator("[data-go=set-translate]").first().click();
  await page.getByRole("switch", { name: "자막 보기" }).click();
  await button(page, "설정 닫기").click();
  await expect(page).toHaveURL(/no-cc-chat$/);
  await expect(page.locator(".rev-sidechat input")).toHaveValue("다음 판");
  await expect(button(page, "자막")).toHaveAttribute("aria-pressed", "false");
});

test("AI에서 용어 등록을 요청하면 명령값을 채우고 취소 시 원래 대화로 돌아온다", async ({
  page,
}) => {
  await page.goto("/screens/chat-casual");
  await button(page, "PingPong AI 열기").click();
  await button(page, "명령어 보기").click();
  await page
    .getByText("/용어 개피 = 체력이 거의 없다", { exact: true })
    .click();
  await button(page, "AI에게 보내기").click();
  await expect(page.locator("input[name=term]")).toHaveValue("개피");
  await expect(page.locator("input[name=meaning]")).toHaveValue(
    "체력이 거의 없다",
  );
  await button(page, "취소").click();
  await expect(page).toHaveURL(/chat-casual$/);
  await expect(page.locator(".assistant-panel")).toBeVisible();
});

test("우클릭 채널 편집과 방 설정은 각각 선택한 채널을 연다", async ({
  page,
}) => {
  await page.goto("/screens/room-chat");
  for (const [selector, label, name] of [
    ['[data-channel="잡담"] .sy-item', "채널 편집", "잡담"],
    ['[data-room-id="5"] .sy-room', "방 설정", "스쿼드 1"],
  ]) {
    await page.locator(selector).click({ button: "right" });
    await page.getByRole("menuitem", { name: label }).click();
    await expect(
      page.getByRole("heading", { name: name + " 채널 권한" }),
    ).toBeVisible();
    await button(page, "서버 설정 닫기").click();
    await expect(page).toHaveURL(/room-chat$/);
  }
});
