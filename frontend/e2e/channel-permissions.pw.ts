import { test, expect } from "@playwright/test";

test("채널 권한 시안은 대상별로 편집하고 초기화와 되돌리기를 구분한다", async ({
  page,
}) => {
  const requests: string[] = [];
  page.on("request", (req) => {
    if (req.url().includes("/permissions")) requests.push(req.method());
  });
  await page.goto("/screens/channel-settings");
  const read = page.getByRole("group", { name: "채널 읽기" });
  const save = page.getByRole("button", { name: "변경 저장" });
  await expect(save).toBeDisabled();
  await read.getByRole("button", { name: "허용" }).click();
  await page.getByRole("button", { name: /민재 개인/ }).click();
  await read.getByRole("button", { name: "거부" }).click();
  await save.click({ timeout: 5000 });
  await expect(page.getByText("시안에 저장했습니다.")).toBeVisible();
  await page.getByRole("button", { name: "초기화", exact: true }).click();
  await expect(read.getByRole("button", { name: "상속" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(
    page.getByRole("switch", { name: "비공개 채널" }),
  ).toHaveAttribute("aria-checked", "true");
  await page.getByRole("button", { name: "되돌리기" }).click();
  await expect(read.getByRole("button", { name: "거부" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.getByRole("button", { name: /관리자 기본 역할/ }).click();
  await expect(read.getByRole("button", { name: "허용" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.getByRole("button", { name: /모두 서버 멤버/ }).click();
  await expect(read.getByRole("button", { name: "허용" })).toBeEnabled();
  await page.goto("/screens/channel-settings?preview=member");
  await expect(
    page.getByText("서버 소유자만 채널 권한을 설정할 수 있습니다."),
  ).toBeVisible();
  await expect(save).toHaveCount(0);
  expect(requests).toEqual([]);
});

test("비공개와 모두 읽기를 양방향으로 연결하고 편집할 때 서버 메뉴를 닫는다", async ({
  page,
}) => {
  await page.goto("/screens/channel-settings");
  const menu = page.getByRole("button", { name: /서버 전환,/ });
  await menu.click();
  await expect(menu).toHaveAttribute("aria-expanded", "true");
  await page.getByRole("switch", { name: "비공개 채널" }).click();
  await expect(menu).toHaveAttribute("aria-expanded", "false");
  await page.getByRole("button", { name: /모두 서버 멤버/ }).click();
  const read = page.getByRole("group", { name: "채널 읽기" });
  const toggle = page.getByRole("switch", { name: "비공개 채널" });
  const allow = read.getByRole("button", { name: "허용" });
  const deny = read.getByRole("button", { name: "거부" });
  await expect(read.getByRole("button", { name: "상속" })).toHaveCount(0);
  await expect(allow).toHaveAttribute("aria-pressed", "true");
  await deny.click();
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await allow.click();
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await toggle.click();
  await expect(deny).toHaveAttribute("aria-pressed", "true");
});
