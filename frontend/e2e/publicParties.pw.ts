import { expect, type Page, test } from "@playwright/test";
import rooms from "../../contracts/room/public-rooms.response.json" with { type: "json" };

const party = rooms.items[0];
const list = /\/api\/v1\/rooms(?:\?.*)?$/;

async function submitProfile(page: Page) {
  await page.getByLabel("닉네임").fill("손님");
  for (const box of await page.getByRole("checkbox", { name: /필수/ }).all())
    await box.check();
  await page.getByRole("button", { name: "임시방 입장" }).click();
}

test.beforeEach(async ({ page }) => {
  await page.route("**/api/v1/room-sessions/current", (route) =>
    route.fulfill({ json: { state: "none" } }),
  );
});

test("조회 실패 후 다시 시도하고 로그인 만료 시 기존 목록을 숨긴다", async ({
  page,
}) => {
  let status = 503;
  await page.route(list, (route) =>
    route.fulfill({
      status,
      json:
        status === 200
          ? rooms
          : { code: status === 401 ? "LOGIN_REQUIRED" : "SERVICE_UNAVAILABLE" },
    }),
  );
  await page.goto("/screens/home");
  const section = page.getByRole("region", { name: "공개 파티" });
  await expect(section).toContainText("목록을 불러오지 못했어요");
  status = 200;
  await section.getByRole("button", { name: "다시 시도" }).click();
  await expect(section).toContainText(party.name);
  status = 401;
  await section.getByRole("button", { name: "새로고침" }).click();
  await expect(section.getByRole("link", { name: "로그인" })).toHaveAttribute(
    "href",
    "/screens/login",
  );
  await expect(section).not.toContainText(party.name);
});

test("필터를 유지해 다음 페이지를 조회하고 마지막 자리를 놓치면 같은 조건의 첫 페이지로 돌아온다", async ({
  page,
}) => {
  const searches: URLSearchParams[] = [];
  let joined = 0;
  const { invite_code: code, ...preview } = party;
  await page.route(list, (route) => {
    const params = new URL(route.request().url()).searchParams;
    searches.push(params);
    const next = params.has("before");
    const item = next
      ? party
      : { ...party, name: "다른 파티", invite_code: "other-link" };
    return route.fulfill({
      json: joined
        ? { items: [], next_before: null }
        : { items: [item], next_before: next ? null : "r_2" },
    });
  });
  await page.route("**/api/v1/invites/" + code, (route) =>
    route.fulfill({ json: preview }),
  );
  await page.route("**/api/v1/invites/" + code + "/join", (route) => {
    joined++;
    return route.fulfill({ status: 409, json: { code: "ROOM_FULL" } });
  });
  await page.goto("/screens/home");
  const section = page.getByRole("region", { name: "공개 파티" });
  const game = section.getByLabel("게임 필터");
  const lang = section.getByLabel("말하기 언어 필터");
  await game.selectOption("pubg");
  await lang.selectOption("ko");
  await section.getByRole("button", { name: "더 보기" }).click();
  await expect(section).toContainText("3 / 4명 · 빈자리 1명");
  await expect(section.getByRole("listitem")).toHaveCount(2);
  await expect(section.getByRole("button", { name: "더 보기" })).toHaveCount(0);
  expect(Object.fromEntries(searches.at(-1)!)).toEqual({
    game: "pubg",
    lang: "ko",
    before: "r_2",
  });
  await section.getByRole("button", { name: party.name + " 참여하기" }).click();
  await expect(page).toHaveURL(/\/rooms\/join$/);
  await expect(page.locator(".room-banner")).toContainText(party.name);
  await submitProfile(page);
  await expect(section.getByRole("alert")).toContainText("방이 가득 찼어요");
  await expect(section).toContainText("조건에 맞는 빈자리가 없어요");
  await expect(game).toHaveValue("pubg");
  await expect(lang).toHaveValue("ko");
  expect(joined).toBe(1);
  expect(Object.fromEntries(searches.at(-1)!)).toEqual({
    game: "pubg",
    lang: "ko",
  });
});

test("입장 응답 유실 후 다른 만석 파티는 목록으로 돌아가고 같은 초대만 재시도한다", async ({
  page,
}) => {
  const { invite_code: code, ...preview } = party;
  const other = { ...party, name: "두 번째 방", invite_code: "other-link" };
  const full = { ...preview, participants: preview.capacity };
  const attempts: string[] = [];
  let otherChecked = false;
  await page.route(list, (route) =>
    route.fulfill({
      json: { ...rooms, items: otherChecked ? [party] : [party, other] },
    }),
  );
  await page.route("**/api/v1/invites/" + code, (route) =>
    route.fulfill({ json: attempts.length ? full : preview }),
  );
  await page.route("**/api/v1/invites/" + other.invite_code, (route) => {
    otherChecked = true;
    return route.fulfill({ json: { ...full, name: other.name } });
  });
  await page.route("**/api/v1/invites/*/join", (route) => {
    expect(route.request().url()).toContain("/invites/" + code + "/join");
    attempts.push(route.request().postDataJSON().request_id);
    return route.abort();
  });

  const section = page.getByRole("region", { name: "공개 파티" });
  const first = section.getByRole("button", { name: party.name + " 참여하기" });
  await page.goto("/screens/home");
  await first.click();
  await submitProfile(page);
  await expect(page.getByRole("alert")).toContainText("이전 입장 결과");

  await page.goto("/screens/home");
  const game = section.getByLabel("게임 필터");
  await game.selectOption("pubg");
  await section.getByRole("button", { name: other.name + " 참여하기" }).click();
  await expect(section.getByRole("alert")).toContainText("방이 가득 찼어요");
  await expect(game).toHaveValue("pubg");
  await expect(section).not.toContainText(other.name);
  expect(attempts).toHaveLength(1);

  await first.click();
  await page.getByRole("button", { name: "이전 입장 다시 시도" }).click();
  await submitProfile(page);
  await page.getByRole("button", { name: "그래도 입장하기" }).click();
  await expect(
    page.getByRole("button", { name: "입력 내용 다시 보기" }),
  ).toBeVisible();
  expect(attempts[0]).toBeTruthy();
  expect(attempts).toEqual([attempts[0], attempts[0]]);
});
