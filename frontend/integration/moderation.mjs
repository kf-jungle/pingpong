// ModerationBrowserTests가 만드는 일회용 회원과 세션만 사용한다.
import { chromium, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const origin = "http://127.0.0.1:" + Number(process.env.TEST_PORT);
const api = origin + "/api/v1/servers/s_1";
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
});
try {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 860 },
  });
  const login = (value) =>
    context.addCookies([{ url: origin, name: "SESSION", value }]);
  await login(process.env.TEST_OWNER);
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const button = (name) => page.getByRole("button", { name, exact: true });
  const capture = async (name) => {
    if (!process.env.PP120_SCREENSHOTS) return;
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({
      path: join(process.env.PP120_SCREENSHOTS, name + ".png"),
      fullPage: true,
    });
  };
  await page.addInitScript(() => {
    if (
      location.pathname === "/index.html" &&
      (location.hash.startsWith("#/screens/") ||
        location.hash.startsWith("#/s/"))
    )
      history.replaceState(null, "", location.hash.slice(1));
  });
  const open = async (path) => {
    await page.goto("about:blank");
    await page.goto(origin + "/index.html#" + path);
  };
  const options = async (version) => {
    await open("/screens/server-options?server_id=s_1");
    const form = page.getByRole("form", { name: "서버 설정" });
    await expect(
      form.getByRole("radio", { name: "공개", exact: true }),
    ).toBeChecked();
    if (version === "after")
      await expect(form).toContainText(
        "차단한 멤버는 해제 전까지 가입할 수 없어요",
      );
    await capture(version + "-public-options");
    await form.getByRole("radio", { name: "비공개", exact: true }).click();
    if (version === "after")
      await expect(form).toContainText(
        "차단 중에는 초대가 있어도 가입할 수 없어요",
      );
    await capture(version + "-private-options");
  };
  const members = async (visible = "하늘") => {
    await open("/screens/members?server_id=s_1");
    await expect(
      page
        .getByRole("list", { name: "서버 멤버" })
        .getByText(visible, { exact: true }),
    ).toBeVisible();
  };

  // 이전 빌드의 화면만 교체한다. 회원 조회는 같은 실제 Spring 서버를 거친다.
  const before = process.env.PP120_BEFORE_DIST;
  if (before && process.env.PP120_SCREENSHOTS) {
    const assets = new RegExp(
      "^" +
        origin.replaceAll(".", "\\.") +
        "/(?:index\\.html|assets/[a-zA-Z0-9_.-]+)$",
    );
    await page.route(assets, (route) =>
      route.fulfill({
        path: join(before, new URL(route.request().url()).pathname),
      }),
    );
    await members();
    await capture("before-members");
    await options("before");
    await page.unroute(assets);
  }
  await options("after");
  await members();
  await capture("after-members");
  const list = page.getByRole("region", { name: "차단 목록" });
  // 이미 열린 관리 화면에서 일반 회원 세션으로 바뀌면 차단 목록을 볼 수 없다.
  await login(process.env.TEST_MEMBER);
  const denied = page.waitForResponse(api + "/bans");
  await button("차단 목록").click();
  expect((await denied).status()).toBe(403);
  await expect(list.getByRole("alert")).toContainText("권한");
  await capture("bans-denied");
  await login(process.env.TEST_OWNER);
  const retry = page.waitForResponse(api + "/bans");
  await list.getByRole("button", { name: "다시 시도" }).click();
  expect((await retry).status()).toBe(200);
  await expect(list.getByRole("status")).toContainText("차단한 멤버가 없어요");
  await capture("empty-bans");
  await button("멤버 관리").click();

  const dialog = page.getByRole("dialog");
  const row = page.getByRole("listitem").filter({ hasText: "하늘" });
  const choose = async (action, target = "하늘#0002") => {
    await button(target + " 제재").click();
    await dialog.getByRole("button", { name: action, exact: true }).click();
  };
  const ids = new Set();
  const examples = {
    타임아웃: "timeout",
    "타임아웃 해제": "clear-timeout",
    내보내기: "kick",
    차단: "ban",
    "차단 해제": "unban",
    "서버 나가기": "leave",
  };
  const submit = async (action, method, path, status = 204, actor = "u_1") => {
    const sample = JSON.parse(
      readFileSync(
        "../contracts/member/" + examples[action] + ".request.json",
        "utf8",
      ),
    );
    if (sample.reason) await dialog.getByRole("textbox").fill(sample.reason);
    const pending = page.waitForResponse(
      (r) => r.url() === api + path && r.request().method() === method,
    );
    await button(action + " 확인").click();
    const response = await pending;
    expect(response.status()).toBe(status);
    const body = response.request().postDataJSON();
    // 예시의 시각 자리에는 화면이 목록에서 읽은 실제 제재 시각이 들어간다.
    for (const key of ["expected_timeout_until", "expected_banned_at"])
      if (sample[key]) {
        expect(Date.parse(body[key])).not.toBeNaN();
        sample[key] = body[key];
      }
    expect(body).toEqual({
      ...sample,
      expected_user_id: actor,
      request_id: body.request_id,
    });
    expect(body.request_id).toMatch(/^[0-9a-f-]{36}$/);
    expect(ids.has(body.request_id)).toBe(false);
    ids.add(body.request_id);
    if (status === 204) await expect(dialog).toHaveCount(0);
    else expect((await response.json()).code).toBe("FORBIDDEN");
    return body;
  };

  // 두 계정 모두 실행 가능한 동작에서 세션만 바꾼다. 거절 뒤 원래 계정으로 다시 명단을 읽는다.
  const rejectSwitched = async (action, method, path) => {
    const leaving = action === "서버 나가기";
    await login(leaving ? process.env.TEST_MEMBER : process.env.TEST_MODERATOR);
    await submit(action, method, path, 403, leaving ? "u_3" : "u_1");
    await expect(page.getByRole("alert")).toContainText("권한");
    if (action === "차단") await capture("account-changed");
    await login(leaving ? process.env.TEST_MODERATOR : process.env.TEST_OWNER);
    await members(action === "차단 해제" ? "바다" : "하늘");
    await expect(page.getByRole("alert")).toHaveCount(0);
  };
  const publicJoin = async (userId) => {
    await open("/screens/explore");
    await expect(page.getByRole("list", { name: "공개 서버" })).toContainText(
      "멤버 3명",
    );
    const pending = page.waitForResponse(api + "/join");
    const confirmed = page.waitForEvent("dialog").then(async (prompt) => {
      const message = prompt.message();
      await prompt.accept();
      return message;
    });
    await button("주말 파티 참여하기").click();
    expect(await confirmed).toContain("멤버 관리에서 서버를 나갈 수 있어요");
    const response = await pending;
    expect(response.request().postDataJSON()).toEqual({
      expected_user_id: userId,
    });
    return response;
  };
  const banned = async (response) => {
    expect(response.status()).toBe(403);
    expect((await response.json()).code).toBe("SERVER_BANNED");
    await expect(page.getByRole("alert")).toContainText(
      "차단되어 가입할 수 없어요",
    );
  };
  const timeout = "/members/u_2/timeout";
  await choose("타임아웃");
  await button("10분").click();
  await rejectSwitched("타임아웃", "PUT", timeout);
  await expect(row).not.toContainText("타임아웃 종료");
  await choose("타임아웃");
  await button("10분").click();
  await capture("timeout");
  expect((await submit("타임아웃", "PUT", timeout)).duration_seconds).toBe(600);
  await expect(row).toContainText("타임아웃 종료");
  await choose("타임아웃 해제");
  await rejectSwitched("타임아웃 해제", "DELETE", timeout);
  await expect(row).toContainText("타임아웃 종료");
  await choose("타임아웃 해제");
  await submit("타임아웃 해제", "DELETE", timeout);
  await expect(row).not.toContainText("타임아웃 종료");

  await choose("차단");
  await expect(button("차단 확인")).toBeDisabled();
  await rejectSwitched("차단", "PUT", "/bans/u_2");
  await choose("차단");
  await expect(dialog).toContainText("재가입");
  await expect(dialog.getByRole("textbox")).toHaveValue("");
  await capture("ban");
  await dialog.getByRole("textbox").fill("차단 취소 시험");
  await button("취소").click();
  await choose("차단");
  await expect(dialog.getByRole("textbox")).toHaveValue("");
  await submit("차단", "PUT", "/bans/u_2");
  await expect(row).toHaveCount(0);
  await login(process.env.TEST_MEMBER);
  await banned(await publicJoin("u_2"));
  await expect(page).toHaveURL(origin + "/screens/explore");
  await capture("public-banned");
  await open("/s/testOnly");
  await expect(dialog).toContainText("멤버 3명");
  const invite = page.waitForResponse(
    origin + "/api/v1/server-invites/testOnly/join",
  );
  await button("서버에 들어가기").click();
  await banned(await invite);
  await capture("invite-banned");
  await login(process.env.TEST_OWNER);
  await members("바다");
  await expect(row).toHaveCount(0);
  const bans = page.waitForResponse(api + "/bans");
  await button("차단 목록").click();
  await expect(list).toContainText("하늘");
  const data = await (await bans).json();
  expect(data).toEqual({
    server_id: "s_1",
    items: [
      {
        user_id: "u_2",
        nickname: "하늘",
        tag: "0002",
        banned_at: expect.any(String),
        can_unban: true,
      },
    ],
  });
  await capture("bans");
  await button("하늘#0002 차단 해제").click();
  await expect(button("차단 해제 확인")).toBeDisabled();
  await rejectSwitched("차단 해제", "DELETE", "/bans/u_2");
  await button("차단 목록").click();
  await button("하늘#0002 차단 해제").click();
  await capture("unban");
  await submit("차단 해제", "DELETE", "/bans/u_2");
  await expect(list.getByRole("status")).toContainText("차단한 멤버가 없어요");
  await button("멤버 관리").click();
  await expect(row).toContainText("하늘");
  await login(process.env.TEST_MEMBER);
  await members();
  await expect(row).toContainText("하늘");
  await login(process.env.TEST_OWNER);
  await members();
  await choose("내보내기", "바다#0004");
  await rejectSwitched("내보내기", "DELETE", "/members/u_4");
  await choose("내보내기", "바다#0004");
  await capture("kick");
  await submit("내보내기", "DELETE", "/members/u_4");
  await expect(page.getByText("바다", { exact: true })).toHaveCount(0);
  await expect(button("서버 나가기")).toHaveCount(0);

  await login(process.env.TEST_KICKED);
  const joined = await publicJoin("u_4");
  expect(joined.status()).toBe(201);
  await expect(page).toHaveURL(/\/screens\/channel-text\?server_id=s_1/);
  const roster = page.waitForResponse(api + "/members");
  await members("바다");
  const restored = (await (await roster).json()).members.find(
    (item) => item.user_id === "u_4",
  );
  expect(restored).toMatchObject({ role: "member", role_ids: [] });
  await capture("public-rejoined");
  await login(process.env.TEST_MODERATOR);
  await members();
  await button("서버 나가기").click();
  await rejectSwitched("서버 나가기", "DELETE", "/members/me");
  await button("서버 나가기").click();
  await capture("leave");
  await submit("서버 나가기", "DELETE", "/members/me", 204, "u_3");
  await expect(page).toHaveURL(origin + "/screens/home");
} finally {
  await browser.close();
}
