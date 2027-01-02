import dm from "../../contracts/dm/create.response.json" with { type: "json" };
import direct from "../../contracts/websocket/direct-message.created.json" with { type: "json" };
import invitation from "../../contracts/websocket/room-invite.created.json" with { type: "json" };
import { test, expect, type WebSocketRoute } from "@playwright/test";

// 별도로 실행 중인 개발 서버의 로그인 상태가 브라우저 시나리오를 바꾸지 않게 한다.
test.beforeEach(async ({ context }) => {
  await context.route("**/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    await route.abort();
    throw new Error("테스트에서 처리하지 않은 API " + path);
  });
  await context.route("**/api/v1/servers", (route) =>
    route.fulfill({ json: { items: [] } }),
  );
  await context.route("**/api/v1/room-sessions/current", (route) =>
    route.fulfill({ status: 204 }),
  );
  await context.route("**/api/v1/blocks", (route) =>
    route.fulfill({ json: { items: [] } }),
  );
  await context.route("**/api/v1/dms", (route) =>
    route.fulfill({ json: { items: [], next_before: null } }),
  );
  await context.route("**/api/v1/dms/dm_41", (route) =>
    route.fulfill({ json: { ...dm, channel_id: "dm_41" } }),
  );
});

test("알림 설정 저장, 첫 이벤트 즉시 처리, 재전송과 복구 중복 방지", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "Notification", {
      value: class {
        static permission = "granted";
        constructor(title: string, options: NotificationOptions) {
          document.body.dataset.last = title + " / " + options.body;
          document.body.dataset.popups = String(
            Number(document.body.dataset.popups || 0) + 1,
          );
        }
      },
    });
  });
  const server = { server_id: "s", server_name: "연습" };
  const target = {
    ...server,
    channel_id: "c",
    channel_name: "공지",
    latest_seq: "0",
  };
  const pref = {
    user_id: "me",
    mode: "ALL",
    mentions: true,
    allow_mentions_when_muted: false,
    targets: [server, target],
  };
  await page.route("**/api/v1/me", (r) =>
    r.fulfill({
      json: {
        user_id: "me",
        nickname: "테스트",
        tag: "0001",
        email: null,
        has_password: false,
        speak_lang: null,
        listen_lang: null,
        ai_processing: null,
      },
    }),
  );
  let rejectNext = true;
  await page.route("**/api/v1/me/notification-settings", (r) => {
    if (r.request().method() === "PATCH" && rejectNext) {
      rejectNext = false;
      return r.fulfill({ status: 503, json: { code: "UNAVAILABLE" } });
    }
    if (r.request().method() === "PATCH")
      Object.assign(pref, r.request().postDataJSON());
    return r.fulfill({ json: pref });
  });
  const sockets: WebSocketRoute[] = [];
  await page.routeWebSocket("**/ws/me", (ws) => {
    sockets.push(ws);
  });
  await page.goto("/screens/set-notify");
  const select = page.getByRole("button", { name: "받을 알림", exact: true });
  await expect(select).toHaveText("모든 메시지");
  const channelMenu = page.getByRole("button", { name: "연습 공지 알림" });
  await expect(channelMenu).toHaveText("모든 메시지");
  await channelMenu.click();
  const menu = page.getByRole("group", { name: "연습 공지 알림" });
  await expect(menu.getByRole("button")).toHaveText([
    "모든 메시지",
    "멘션만",
    "무음",
  ]);
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(channelMenu).toBeFocused();
  await select.click();
  await expect(
    page.getByRole("button", { name: "모든 메시지", exact: true }),
  ).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(
    page.getByRole("button", { name: "멘션만", exact: true }),
  ).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("alert")).toContainText("저장하지 못했어요");
  await expect(select).toHaveText("모든 메시지");
  await page.getByRole("button", { name: "다시 시도" }).click();
  await expect(select).toHaveText("멘션만");
  await expect(page.getByText("저장했어요.", { exact: true })).toBeVisible();
  await expect(channelMenu).toHaveText("멘션만");
  await expect.poll(() => sockets.length).toBe(1);
  const count = () => page.locator("body").getAttribute("data-popups");
  const msg = (id: string) => ({
    message_id: id,
    channel_id: "c",
    text: "안녕하세요 <@me> 같이 해요!",
    author: { user_id: "other", nickname: "보낸이" },
    channel_seq: String(id.charCodeAt(0) - 96),
    created_at: new Date().toISOString(),
  });
  const send = (id: string, mention: boolean) =>
    sockets.at(-1)!.send(
      JSON.stringify(
        mention
          ? {
              type: "mention.created",
              data: {
                message_id: id,
                channel_id: "c",
                from_user: { user_id: "other", nickname: "보낸이" },
                text: msg(id).text,
              },
            }
          : { type: "message.created", data: { message: msg(id) } },
      ),
    );
  send("a", true);
  await expect.poll(count).toBe("1");
  const preview = "보낸이 · 연습 #공지 / 안녕하세요 @테스트 같이 해요!";
  await expect(page.locator("body")).toHaveAttribute("data-last", preview);
  send("a", false);
  send("b", false);
  await expect.poll(count).toBe("2");
  await expect(page.locator("body")).toHaveAttribute("data-last", preview);
  send("b", true);
  target.latest_seq = "3";
  await page.route("**/api/v1/channels/c/messages?*", (r) =>
    r.fulfill({
      json: {
        items: [msg("c")],
        next_before: null,
        next_after: null,
        through: "3",
      },
    }),
  );
  await sockets[0].close();
  await expect.poll(count, { timeout: 9000 }).toBe("3");
  send("c", true);
  await page.evaluate(() =>
    history.pushState({}, "", "/screens/channel-text?channel_id=c"),
  );
  send("d", true);
  await page.waitForFunction(async () => {
    const db = await new Promise<IDBDatabase>((resolve) => {
      const open = indexedDB.open("pingpong-notifications");
      open.onsuccess = () => resolve(open.result);
    });
    const has = await new Promise<boolean>((resolve) => {
      const request = db
        .transaction("seen")
        .objectStore("seen")
        .get(JSON.stringify(["me", "c", "d"]));
      request.onsuccess = () => resolve(!!request.result);
    });
    db.close();
    return has;
  });
  expect(await count()).toBe("3");
  await page.evaluate(() => history.pushState({}, "", "/screens/set-notify"));
  send("d", false);
  send("e", true);
  await expect.poll(count).toBe("4");
});

test("서버 목록 오류를 복구하고 음성·채팅·공지와 기존 알림 주소를 구분한다", async ({
  page,
}) => {
  const a = { server_id: "a", server_name: "첫 서버" };
  const b = { server_id: "b", server_name: "둘째 서버" };
  const targets = [
    a,
    b,
    { ...a, channel_id: "c1", channel_name: "일반", can_write: true },
    { ...b, channel_id: "c2", channel_name: "일반", can_write: true },
    { ...b, channel_id: "c3", channel_name: "공지" },
  ];
  await page.routeWebSocket("**/ws/me", () => {});
  let first = true;
  await page.route("**/api/v1/**", (route) => {
    const path = new URL(route.request().url()).pathname.slice(
      "/api/v1/".length,
    );
    const json = (value: unknown) => route.fulfill({ json: value });
    if (path === "me")
      return json({
        user_id: "me",
        nickname: "테스트",
        tag: "0001",
        email: null,
        has_password: false,
        speak_lang: null,
        listen_lang: null,
        ai_processing: null,
      });
    if (path === "me/notification-settings")
      return json({
        user_id: "me",
        mode: "ALL",
        mentions: true,
        allow_mentions_when_muted: false,
        targets,
      });
    if (path === "room-sessions/current") return route.fulfill({ status: 204 });
    if (path.match(/^channels\/c[123]\/messages$/))
      return json({
        items: [],
        next_before: null,
        next_after: null,
        through: "0",
      });
    if (path === "servers/a" && first) {
      first = false;
      return route.fulfill({ status: 503, json: { code: "UNAVAILABLE" } });
    }
    const servers = [a, b].map((s) => ({
      server_id: s.server_id,
      name: s.server_name,
      owner_user_id: "me",
    }));
    if (path === "servers") return json({ items: servers });
    const server = servers.find((s) => path === "servers/" + s.server_id);
    if (server)
      return json({
        server,
        categories: [],
        can_create_channel: true,
        channels: [
          ...targets
            .filter(
              (t) => t.server_id === server.server_id && "channel_id" in t,
            )
            .map((t) => ({
              channel_id: "channel_id" in t ? t.channel_id : null,
              name: "channel_name" in t ? t.channel_name : null,
              type:
                "channel_id" in t && t.channel_id === "c3"
                  ? "announcement"
                  : "text",
              category_id: null,
              participants: null,
              langs: null,
            })),
          ...(server.server_id === "a"
            ? [
                {
                  channel_id: "v",
                  name: "로비",
                  type: "voice",
                  category_id: null,
                  participants: 0,
                  langs: [],
                },
              ]
            : []),
        ],
      });
    return route.fulfill({ status: 501, json: { code: "NOT_IMPLEMENTED" } });
  });
  const tree = page.getByRole("navigation", { name: "서버 채널" });
  const heading = (name: string) =>
    page.getByRole("heading", { name, level: 1, exact: true });
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await page.goto("/screens/home");
  await expect(tree).toHaveCount(0);
  await button("홈").click();
  const menu = page.getByRole("navigation", { name: "서버 전환" });
  await menu.getByRole("link", { name: "첫 서버" }).click();
  await tree.getByRole("button", { name: "다시 시도" }).click();
  await expect(heading("일반")).toBeVisible();
  await expect(
    page.getByRole("textbox", { name: "메시지 입력" }),
  ).toBeVisible();
  await tree.getByRole("link", { name: /로비/ }).click();
  await expect(heading("로비")).toBeVisible();
  await expect(page.getByRole("textbox", { name: "메시지 입력" })).toHaveCount(
    0,
  );
  await button("첫 서버").click();
  await menu.getByRole("link", { name: "둘째 서버" }).click();
  await expect(page).toHaveURL(/channel_id=c2$/);
  await expect(tree.getByText("로비")).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 740 });
  await button("사이드바 열기").click();
  await tree.getByRole("link", { name: "공지" }).click();
  await expect(heading("공지")).toBeVisible();
  await expect(tree).toBeHidden();
  await page.goBack();
  await expect(heading("일반")).toBeVisible();
  await page.goto("/screens/channel-text?channel_id=unknown");
  await expect(page.getByText("이 채널을 볼 수 없어요.")).toBeVisible();
  await expect(page.getByRole("textbox", { name: "메시지 입력" })).toHaveCount(
    0,
  );
});

const recipient = {
  user_id: "u_b",
  nickname: "수신인",
  tag: "0001",
  email: null,
  has_password: false,
  speak_lang: null,
  listen_lang: null,
  ai_processing: null,
};
const recipientSettings = {
  user_id: recipient.user_id,
  mode: "ALL",
  mentions: true,
  allow_mentions_when_muted: false,
  targets: [],
};

test("데스크톱 알림을 끄고 다른 탭이 DM을 먼저 받아도 활성 탭에서 알린다", async ({
  page,
  context,
}) => {
  const background = await context.newPage();
  const sockets: WebSocketRoute[] = [];
  await context.routeWebSocket("**/ws/me", (ws) => {
    sockets.push(ws);
  });
  await context.route("**/api/v1/me", (r) => r.fulfill({ json: recipient }));
  await context.route("**/api/v1/me/notification-settings", (r) =>
    r.fulfill({ json: recipientSettings }),
  );
  await background.route("**/api/v1/channels/dm_41/messages*", (r) =>
    r.fulfill({
      json: { items: [], through: "0", next_before: null, next_after: null },
    }),
  );
  // 헤드리스에서는 두 탭이 모두 보일 수 있으므로 포커스만 고정한다.
  await background.addInitScript(() => {
    localStorage.setItem("pingpong:notifications:u_b", "off");
    Object.defineProperty(document, "hasFocus", { value: () => false });
  });
  await background.goto("/screens/dm?channel_id=dm_41");
  await expect.poll(() => sockets.length).toBe(1);
  await page.bringToFront();
  await page.goto("/screens/set-notify");
  await expect.poll(() => sockets.length).toBe(2);
  const frame = JSON.stringify(direct);
  sockets[0].send(frame);
  await expect(
    background.getByText(direct.data.message.text, { exact: true }),
  ).toBeVisible();
  sockets[1].send(frame);
  await expect(
    page.getByRole("link", { name: direct.data.message.text }),
  ).toBeVisible();
  await expect(background.locator(".notify-preview")).toHaveCount(0);
});

test("파티 초대는 한 번만 알리고 수신자의 DM에서 현재 상태를 확인한다", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "Notification", {
      value: class {
        static permission = "granted";
        onclick?: () => void;
        constructor(title: string, options: NotificationOptions) {
          document.body.dataset.last = title + " / " + options.body;
          document.body.dataset.popups = String(
            Number(document.body.dataset.popups || 0) + 1,
          );
          window.addEventListener(
            "test-notification-click",
            () => this.onclick?.(),
            { once: true },
          );
        }
        close() {
          document.body.dataset.closed = "true";
        }
      },
    });
  });
  await page.route("**/api/v1/me", (r) => r.fulfill({ json: recipient }));
  await page.route("**/api/v1/me/notification-settings", (r) =>
    r.fulfill({ json: recipientSettings }),
  );
  const original = invitation.data.message;
  const other = (id: string, own = false) => ({
    ...original,
    message_id: "m_" + id,
    channel_seq: id,
    author: own ? { user_id: "u_b", nickname: "수신인" } : original.author,
    room_invite: {
      ...original.room_invite,
      invite_id: "inv_" + id,
      room_name: "파티 " + id,
    },
  });
  const items = [original, other("2"), other("3", true), other("4")];
  await page.route("**/api/v1/channels/dm_41/messages*", (r) =>
    r.fulfill({
      json: { items, through: "4", next_after: null, next_before: null },
    }),
  );
  const checks: string[] = [];
  let unavailable = true;
  await page.route("**/api/v1/room-invites/*/status", (r) => {
    const id = new URL(r.request().url()).pathname.split("/").at(-2)!;
    checks.push(id);
    if (id === "inv_4" && unavailable)
      return r.fulfill({ status: 503, json: { code: "UNAVAILABLE" } });
    return r.fulfill({
      json: {
        status:
          id === "inv_1" ? "EXPIRED" : id === "inv_2" ? "REVOKED" : "ACTIVE",
      },
    });
  });
  const sockets: WebSocketRoute[] = [];
  await page.routeWebSocket("**/ws/me", (ws) => {
    sockets.push(ws);
  });
  await page.goto("/screens/set-notify");
  await expect.poll(() => sockets.length).toBe(1);
  const send = (message: typeof original) =>
    sockets[0].send(
      JSON.stringify({ type: "message.created", data: { message } }),
    );
  send(items[2]);
  send(original);
  send(original);
  const body = page.locator("body");
  await expect(body).toHaveAttribute(
    "data-last",
    "해솔 · 개인 메시지 / 듀오 <@u_b> 파티에 초대했어요.",
  );
  expect(checks).toHaveLength(0);
  await page.evaluate(() =>
    window.dispatchEvent(new Event("test-notification-click")),
  );
  await expect(page).toHaveURL(/\/screens\/dm\?channel_id=dm_41$/);
  await expect(body).toHaveAttribute("data-closed", "true");
  for (const label of [
    "만료된 초대",
    "사용할 수 없는 초대",
    "파티 초대를 보냈어요",
    "초대를 확인하지 못했어요",
  ])
    await expect(page.getByText(label, { exact: true })).toBeVisible();
  expect(checks).not.toContain("inv_3");
  const join = page.getByRole("button", { name: "참여", exact: true });
  await expect(join).toHaveCount(0);
  unavailable = false;
  const retry = page.getByRole("button", { name: "다시 확인", exact: true });
  await retry.focus();
  await page.keyboard.press("Enter");
  await expect(join).toHaveCount(1);
  await expect(join).toBeEnabled();
  await expect(join).toBeFocused();
  await expect(join).toHaveAccessibleDescription("파티 4");
  send(other("5"));
  await expect(page.getByText("파티 5", { exact: true })).toBeVisible();
  await expect(join).toHaveCount(2);
  await expect(body).toHaveAttribute("data-popups", "1");
  await expect(page.getByRole("textbox", { name: "메시지 입력" })).toHaveCount(
    0,
  );
  const text = { ...direct.data.message, message_id: "m_6", channel_seq: "6" };
  const frame = JSON.stringify({
    ...direct,
    data: { ...direct.data, message: text },
  });
  sockets[0].send(frame);
  await expect(page.getByText(text.text, { exact: true })).toBeVisible();
  await expect(body).toHaveAttribute("data-popups", "1");
  await page.evaluate(() => history.pushState({}, "", "/screens/home"));
  const next = JSON.stringify({
    ...direct,
    data: {
      ...direct.data,
      message: { ...text, message_id: "m_7", channel_seq: "7" },
    },
  });
  sockets[0].send(next);
  sockets[0].send(next);
  await expect(body).toHaveAttribute(
    "data-last",
    "해솔 · 개인 메시지 / 같이 시작할까요?",
  );
  await expect(body).toHaveAttribute("data-popups", "2");
  await page.route("**/api/v1/me/notification-settings", (r) =>
    r.fulfill({ status: 401, json: { code: "LOGIN_REQUIRED" } }),
  );
  expect(
    await page.evaluate(() => localStorage.getItem("pingpong:member")),
  ).toBe("1");
  await sockets[0].close({ code: 1008 });
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem("pingpong:member")))
    .toBeNull();
});

test("설정 재조회 중 소켓이 끊겨도 새 설정으로 보류한 채널 알림을 한 번만 표시한다", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "Notification", {
      value: class {
        static permission = "granted";
        constructor(title: string, options: NotificationOptions) {
          document.body.dataset.last = title + " / " + options.body;
          document.body.dataset.popups = String(
            Number(document.body.dataset.popups || 0) + 1,
          );
        }
      },
    });
  });
  const server = { server_id: "s", server_name: "연습" };
  const target = {
    ...server,
    channel_id: "c",
    channel_name: "일반",
    latest_seq: "9",
  };
  const pref = {
    user_id: recipient.user_id,
    mode: "ALL",
    mentions: true,
    allow_mentions_when_muted: false,
    targets: [server, target],
  };
  await page.route("**/api/v1/me", (r) => r.fulfill({ json: recipient }));
  let holdNext = false;
  let release: (() => void) | undefined;
  await page.route("**/api/v1/me/notification-settings", async (r) => {
    if (holdNext) {
      holdNext = false;
      await new Promise<void>((resolve) => {
        release = resolve;
      });
    }
    await r.fulfill({ json: pref });
  });
  const sockets: WebSocketRoute[] = [];
  await page.routeWebSocket("**/ws/me", (ws) => {
    sockets.push(ws);
  });
  await page.goto("/screens/set-notify");
  await expect.poll(() => sockets.length).toBe(1);
  const send = (seq: number) =>
    sockets.at(-1)!.send(
      JSON.stringify({
        type: "message.created",
        data: {
          message: {
            message_id: "m" + seq,
            channel_id: "c",
            channel_seq: String(seq),
            author: { user_id: "other", nickname: "보낸이" },
            text: "메시지 " + seq,
            created_at: "2026-12-31T12:00:00Z",
          },
        },
      }),
    );
  const count = () => page.locator("body").getAttribute("data-popups");
  send(10);
  await expect.poll(count).toBe("1");
  target.latest_seq = "10";
  holdNext = true;
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect.poll(() => !!release).toBe(true);
  send(11);
  target.latest_seq = "11";
  // JS 이벤트 큐를 거쳐 보류 알림이 들어간 뒤에도 아직 팝업이 없어야 한다.
  await page.waitForTimeout(150);
  expect(await count()).toBe("1");
  await sockets[0].close();
  release?.();
  await expect.poll(() => sockets.length, { timeout: 9000 }).toBe(2);
  await expect.poll(count).toBe("2");
  await expect(page.locator("body")).toHaveAttribute(
    "data-last",
    "보낸이 · 연습 #일반 / 메시지 11",
  );
  send(11);
  send(12);
  await expect.poll(count).toBe("3");
  await expect(page.locator("body")).toHaveAttribute(
    "data-last",
    "보낸이 · 연습 #일반 / 메시지 12",
  );
});
