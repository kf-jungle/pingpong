// DmBrowserTests가 시작한 격리된 로컬 서버와 테스트 세션 네 개만 사용한다.
import { mkdirSync } from "node:fs";
import { chromium, expect } from "@playwright/test";

const origin = "http://127.0.0.1:" + process.env.TEST_PORT;
const shots = process.env.PP50_SHOTS;
if (shots) mkdirSync(shots, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
});
const errors = [];

async function open(cookie, path = "/screens/friends") {
  const context = await browser.newContext({
    locale: "ko-KR",
    viewport: { width: 1280, height: 800 },
  });
  await context.addCookies([{ url: origin, name: "SESSION", value: cookie }]);
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript((first) => {
    // 정적 서버에는 화면 주소가 없어 첫 화면만 index.html로 연다.
    if (location.pathname === "/index.html")
      history.replaceState(null, "", first);
    window.alerts = [];
    Object.defineProperty(window, "Notification", {
      value: class {
        static permission = "granted";
        constructor(title, options) {
          window.alerts.push(title + "|" + options.body);
        }
      },
    });
    const Socket = window.WebSocket;
    window.WebSocket = class extends Socket {
      constructor(...args) {
        super(...args);
        if (this.url.endsWith("/ws/me")) window.chatSocket = this;
      }
    };
  }, path);
  await page.goto(origin + "/index.html");
  await page.waitForFunction(() => window.chatSocket?.readyState === 1);
  await page.waitForLoadState("networkidle");
  return page;
}
// 새로고침하지 않고 앱 안에서 주소만 바꾼다.
const go = (page, path) =>
  page.evaluate((to) => {
    history.pushState(null, "", to);
    dispatchEvent(new PopStateEvent("popstate"));
  }, path);
const button = (page, name) => page.getByRole("button", { name, exact: true });
const list = (page) => page.getByRole("list", { name: "대화 목록" });
const rows = (page) => list(page).getByRole("listitem");
const dialog = (page) => page.getByRole("dialog");
const input = (page) => page.getByRole("textbox", { name: /메시지/ });
const log = (page) => page.locator(".chat-timeline, main").first();
const heading = (page) => page.getByRole("heading", { level: 1 });
const shot = (page, name) =>
  shots && page.screenshot({ path: `${shots}/${name}.png` });
async function say(page, text) {
  await input(page).fill(text);
  await input(page).press("Enter");
  await expect(log(page).getByText(text, { exact: true })).toHaveCount(1);
}
const api = (page, method, path, body) =>
  page.evaluate(
    async ([m, p, b]) => {
      const response = await fetch("/api/v1" + p, {
        method: m,
        headers: b ? { "Content-Type": "application/json" } : undefined,
        body: b && JSON.stringify(b),
      });
      const text = await response.text();
      return { status: response.status, body: text ? JSON.parse(text) : null };
    },
    [method, path, body],
  );
const channelOf = (page) => new URL(page.url()).searchParams.get("channel_id");
const step = (name) => console.log("확인 · " + name);

try {
  const [a, b, c] = await Promise.all([
    open(process.env.TEST_A),
    open(process.env.TEST_B, "/screens/dm"),
    open(process.env.TEST_C, "/screens/dm"),
  ]);

  // 1:1 대화
  const friend = (page, name) =>
    page.getByRole("listitem").filter({ hasText: name });
  await shot(a, "friends");
  await button(friend(a, "Emma"), "메시지").click();
  await expect(heading(a)).toHaveText("Emma #1183");
  const direct = channelOf(a);
  await expect(rows(b)).toHaveCount(0);
  await go(a, "/screens/friends");
  await button(friend(a, "Emma"), "메시지").click();
  await expect(heading(a)).toHaveText("Emma #1183");
  expect(channelOf(a)).toBe(direct);
  await say(a, "오늘 저녁에 한 판 할까요?");
  await expect(rows(b)).toHaveCount(1);
  await expect(rows(b).first()).toContainText("민수 #0427");
  await expect(rows(b).first()).toContainText("오늘 저녁에 한 판 할까요?");
  await expect
    .poll(() => b.evaluate(() => window.alerts))
    .toEqual(["민수 · 개인 메시지|오늘 저녁에 한 판 할까요?"]);
  step("같은 1:1을 다시 열고 첫 글부터 상대 목록과 알림에 보인다");

  const probe = await api(c, "GET", "/dms/" + direct);
  expect([probe.status, probe.body.code]).toEqual([403, "FORBIDDEN"]);
  await go(c, "/screens/dm?channel_id=" + direct);
  await expect(c.getByText("오늘 저녁에 한 판 할까요?")).toHaveCount(0);
  await expect(c.getByText("민수 #0427")).toHaveCount(0);
  await expect(c.getByText("Emma #1183")).toHaveCount(0);
  await shot(c, "no-access");
  step("비참여자에게 내용과 이름이 보이지 않는다");

  await rows(b).first().getByRole("link").click();
  await say(b, "좋아요, 9시에 만나요.");
  await expect(
    log(a).getByText("좋아요, 9시에 만나요.", { exact: true }),
  ).toHaveCount(1);
  await shot(a, "direct");
  await button(b, "대화 더보기").click();
  await button(b, "숨기기").click();
  await expect(b.getByText("목록에서 숨겼어요.")).toBeVisible();
  await expect(rows(b)).toHaveCount(0);
  await say(a, "숨긴 뒤에 온 글");
  await expect(rows(b)).toHaveCount(1);
  await rows(b).first().getByRole("link").click();
  await expect(log(b).getByText("오늘 저녁에 한 판 할까요?")).toBeVisible();
  step("숨긴 대화가 새 글과 함께 지난 글까지 다시 보인다");

  // 차단
  await button(a, "대화 더보기").click();
  await button(a, "차단").click();
  await expect(dialog(a)).toContainText("Emma #1183님을 차단할까요?");
  await shot(a, "block");
  await button(dialog(a), "취소").click();
  expect((await api(a, "GET", "/blocks")).body.items).toEqual([]);
  await button(a, "대화 더보기").click();
  await button(a, "차단").click();
  await button(dialog(a), "차단").click();
  await expect(a.getByText("차단한 사용자예요.")).toBeVisible();
  const notice = await a.getByText("차단했어요.").boundingBox();
  const bar = await a.locator(".chat-readonly").boundingBox();
  expect(notice.y + notice.height).toBeLessThanOrEqual(bar.y);
  await expect(input(a)).toHaveCount(0);
  await expect(log(a).getByText("좋아요, 9시에 만나요.")).toBeVisible();
  await shot(a, "blocked");
  await input(b).fill("거절될 글");
  await input(b).press("Enter");
  await expect(
    b.getByText("이 대화에 메시지를 보낼 수 없어요.").first(),
  ).toBeVisible();
  await expect(input(b)).toHaveCount(0);
  await expect(
    b.getByText("차단", { exact: false }).filter({ visible: true }),
  ).toHaveCount(
    await b.getByRole("button", { name: "차단", exact: true }).count(),
  );
  await expect(a.getByText("거절될 글")).toHaveCount(0);
  for (const [page, tag] of [
    [a, { nickname: "Emma", tag: "1183" }],
    [b, { nickname: "민수", tag: "0427" }],
  ]) {
    const denied = await api(page, "POST", "/friend-requests", tag);
    expect(denied.status).toBe(403);
    expect(JSON.stringify(denied.body)).not.toContain("차단");
  }
  await go(a, "/screens/blocked");
  await expect(a.getByText("#1183", { exact: true })).toBeVisible();
  await shot(a, "block-list");
  await button(a, "차단 해제").click();
  await expect(a.getByText("차단한 사용자가 없어요.")).toBeVisible();
  expect(
    (await api(a, "GET", "/friends")).body.items.map((f) => f.nickname),
  ).not.toContain("Emma");
  await go(a, "/screens/dm?channel_id=" + direct);
  await say(a, "해제한 뒤의 글");
  await expect(log(b).getByText("해제한 뒤의 글")).toBeVisible();
  await say(b, "해제된 뒤의 답장");
  await expect(
    log(a).getByText("해제된 뒤의 답장", { exact: true }),
  ).toHaveCount(1);
  step("차단하면 양쪽이 보내지 못하고 해제하면 상대도 바로 답장한다");

  // 그룹 대화
  await go(a, "/screens/friends");
  await button(friend(a, "지우"), "메시지").waitFor();
  const back = await api(a, "POST", "/friend-requests", {
    nickname: "Emma",
    tag: "1183",
  });
  expect(back.status).toBeLessThan(300);
  const received = await api(b, "GET", "/friend-requests");
  await api(
    b,
    "POST",
    "/friend-requests/" + received.body.received[0].request_id + "/accept",
  );
  await go(b, "/screens/dm");
  await go(c, "/screens/dm");
  await go(a, "/screens/dm-group");
  await a.getByLabel("그룹 이름 (선택)").fill("주말 스쿼드");
  await a.getByLabel(/Emma/).check();
  await expect(button(a, "그룹 만들기")).toBeDisabled();
  await a.getByLabel(/서아/).check();
  await shot(a, "group-form");
  await button(a, "그룹 만들기").click();
  await expect(heading(a)).toHaveText("주말 스쿼드");
  const group = channelOf(a);
  await expect(rows(b)).toHaveCount(1);
  await say(a, "넷이서 시작할까요?");
  await expect(rows(b).first()).toContainText("주말 스쿼드");
  await expect(rows(b).first()).toContainText("민수: 넷이서 시작할까요?");
  await shot(b, "list");
  await rows(b).first().getByRole("link").click();
  await expect(log(b).getByText("넷이서 시작할까요?")).toHaveCount(1);
  const outside = await api(c, "GET", "/channels/" + group + "/messages");
  const write = await api(c, "POST", "/channels/" + group + "/messages", {
    client_message_id: "outside",
    text: "비참여자의 글",
  });
  expect([outside.status, write.status]).toEqual([403, 403]);
  step("그룹의 첫 글이 참여자에게 한 번씩 보이고 비참여자는 읽고 쓸 수 없다");

  await button(b, "참여자 3명").click();
  await button(dialog(b), "이름 바꾸기").click();
  await dialog(b).getByLabel("그룹 이름").fill("평일 스쿼드");
  await button(dialog(b), "저장").click();
  await expect(heading(a)).toHaveText("평일 스쿼드");
  await button(dialog(b), "이름 바꾸기").click();
  await dialog(b).getByLabel("그룹 이름").fill("");
  await button(dialog(b), "저장").click();
  await expect(heading(a)).toHaveText("Emma, 서아");
  step(
    "바꾼 이름이 다른 참여자의 열린 화면에 바로 보이고 지우면 닉네임으로 돌아간다",
  );

  await button(dialog(b), "친구 추가").click();
  await dialog(b).getByLabel(/지우/).check();
  await shot(b, "group-add");
  await button(dialog(b), "추가").click();
  await expect(dialog(b)).toContainText("참여자 4명");
  await shot(b, "group-people");
  await expect(button(a, "참여자 4명")).toBeVisible();
  await b.keyboard.press("Escape");
  await expect(rows(c).first()).toContainText("넷이서 시작할까요?");
  await rows(c).first().getByRole("link").click();
  await expect(log(c).getByText("넷이서 시작할까요?")).toBeVisible();
  await say(c, "저도 들어왔어요.");
  await expect(log(a).getByText("저도 들어왔어요.")).toHaveCount(1);
  await shot(a, "group");
  step("참여자가 추가한 친구가 지난 글부터 읽고 바로 쓴다");

  // 알림 끄기. 다른 화면에 있어야 팝업이 뜬다.
  await go(c, "/screens/friends");
  await c.evaluate(() => (window.alerts.length = 0));
  await say(a, "알림이 오는 글");
  await expect
    .poll(() => c.evaluate(() => window.alerts))
    .toEqual(["민수 · 그룹 대화|알림이 오는 글"]);
  await go(c, "/screens/dm?channel_id=" + group);
  await button(c, "대화 더보기").click();
  await button(c, "알림 끄기").click();
  await expect(button(c, "알림 켜기")).toHaveAttribute("aria-pressed", "true");
  await go(c, "/screens/dm");
  await c.evaluate(() => (window.alerts.length = 0));
  await say(a, "알림을 끈 뒤의 글");
  await expect(rows(c).first()).toContainText("알림을 끈 뒤의 글");
  const other = await api(a, "POST", "/dms", { user_ids: ["u_c"] });
  await api(a, "POST", "/channels/" + other.body.channel_id + "/messages", {
    client_message_id: "other",
    text: "다른 대화의 글",
  });
  await expect
    .poll(() => c.evaluate(() => window.alerts))
    .toEqual(["민수 · 개인 메시지|다른 대화의 글"]);
  await go(c, "/screens/dm?channel_id=" + group);
  await button(c, "대화 더보기").click();
  await button(c, "알림 켜기").click();
  await expect(button(c, "알림 끄기")).toHaveAttribute("aria-pressed", "false");
  await go(c, "/screens/dm");
  await c.evaluate(() => (window.alerts.length = 0));
  await say(a, "알림을 켠 뒤의 글");
  await expect
    .poll(() => c.evaluate(() => window.alerts))
    .toEqual(["민수 · 그룹 대화|알림을 켠 뒤의 글"]);
  step("끈 그룹만 팝업이 없고 다시 켜면 온다");

  // 휴대폰 너비에서 가로로 넘치지 않는다.
  await c.setViewportSize({ width: 390, height: 844 });
  // 왼쪽 메뉴가 접히는 움직임이 끝난 뒤에 본다.
  await c.waitForTimeout(600);
  for (const [path, name] of [
    ["/screens/dm", "phone-list"],
    ["/screens/dm?channel_id=" + group, "phone-group"],
    ["/screens/friends", "phone-friends"],
    ["/screens/dm-group", "phone-group-form"],
  ]) {
    await go(c, path);
    await c.waitForLoadState("networkidle");
    expect(
      await c.evaluate(() => document.documentElement.scrollWidth - innerWidth),
    ).toBeLessThanOrEqual(0);
    await shot(c, name);
  }
  await c.setViewportSize({ width: 1280, height: 800 });
  step("휴대폰 너비에서 화면이 가로로 넘치지 않는다");

  // 나가기
  await go(c, "/screens/dm?channel_id=" + group);
  await button(c, "대화 더보기").click();
  await button(c, "나가기").click();
  await shot(c, "leave");
  await button(dialog(c), "나가기").click();
  await expect(c.getByText("그룹에서 나갔어요.")).toBeVisible();
  await expect(rows(c)).toHaveCount(1);
  await expect(button(a, "참여자 3명")).toBeVisible();
  await expect(log(a).getByText("저도 들어왔어요.")).toBeVisible();
  await c.evaluate(() => (window.alerts.length = 0));
  await say(a, "나간 뒤의 글");
  const gone = await api(c, "GET", "/channels/" + group + "/messages");
  expect(gone.status).toBe(403);
  await go(c, "/screens/dm?channel_id=" + group);
  await expect(c.getByText("나간 뒤의 글")).toHaveCount(0);
  expect(await c.evaluate(() => window.alerts)).toEqual([]);
  step("나간 사람은 지난 글과 새 글을 볼 수 없고 남은 대화는 그대로다");

  // 화면이 없는 네 번째 계정은 API로 나간다.
  await button(b, "대화 더보기").click();
  await button(b, "나가기").click();
  await button(dialog(b), "나가기").click();
  await expect(b.getByText("그룹에서 나갔어요.")).toBeVisible();
  await expect(button(a, "참여자 2명")).toBeVisible();
  const d = await browser.newContext({
    extraHTTPHeaders: { Cookie: "SESSION=" + process.env.TEST_D },
  });
  await button(a, "대화 더보기").click();
  await button(a, "나가기").click();
  const [last] = await Promise.all([
    d.request.delete(origin + "/api/v1/dms/" + group + "/members/me"),
    button(dialog(a), "나가기").click(),
  ]);
  expect(last.status()).toBe(204);
  await expect(a.getByText("그룹에서 나갔어요.")).toBeVisible();
  await d.close();
  step("마지막 두 사람이 동시에 나간다");
  expect(errors).toEqual([]);
} catch (error) {
  if (shots)
    for (const [i, context] of browser.contexts().entries())
      await context.pages()[0]?.screenshot({ path: `${shots}/fail-${i}.png` });
  throw error;
} finally {
  await browser.close();
}
