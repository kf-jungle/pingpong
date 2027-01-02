import {
  expect,
  test,
  type APIResponse,
  type Page,
  type Request,
  type Response,
  type Route,
} from "@playwright/test";

function isEntryPost(request: Request) {
  return (
    request.method() === "POST" &&
    /^\/api\/v1\/(rooms|invites\/[^/]+\/join)$/.test(
      new URL(request.url()).pathname,
    )
  );
}

async function inviteFromChannel(page: Page) {
  await page.locator(".cr-channel-row").hover();
  await page.getByRole("button", { name: "채널에 초대" }).click();
}

async function openConsent(page: Page) {
  const consent = page.getByRole("button", { name: "대화 기록 동의 설정" });
  await expect(consent).toHaveCount(0);
  await page.getByRole("button", { name: "설정", exact: true }).click();
  await consent.click();
}

// 게스트 방에는 회원 홈 링크가 없다. 개발 화면의 라우트만 바꿔 같은 탭의 연결을 검증한다.
async function visitDemoHome(page: Page) {
  await expect(page.getByRole("link", { name: "PingPong 홈" })).toHaveCount(0);
  await page.evaluate(() => {
    history.pushState({ idx: history.state.idx + 1 }, "", "/screens/home");
    window.dispatchEvent(
      new PopStateEvent("popstate", { state: history.state }),
    );
  });
  await expect(
    page.getByRole("region", { name: "참여 중인 임시방" }),
  ).toBeVisible();
}

function roomCount(page: Page) {
  return page.locator(".cr-room-heading");
}

function quickCode(page: Page) {
  return page.getByRole("button", { name: "상단 초대 코드 복사" });
}

async function openRoomCreation(page: Page) {
  await page.getByRole("button", { name: "파티", exact: true }).click();
  await page.getByRole("link", { name: "파티 만들기", exact: true }).click();
}

async function fillRoom(host: Page, capacity = "2") {
  await host.goto("/rooms/new");
  await configureRoom(host, capacity);
}

async function configureRoom(host: Page, capacity = "2") {
  await host.getByRole("checkbox", { name: "임시방으로 만들기" }).check();
  await host.locator('[name="room"]').fill("듀오 연습");
  const size = host.locator('[name="capacity"]');
  const delta = Number(capacity) - Number(await size.inputValue());
  const change = host.getByRole("button", {
    name: delta > 0 ? "한 명 늘리기" : "한 명 줄이기",
  });
  for (let i = 0; i < Math.abs(delta); i++) await change.click();
  await expect(size).toHaveValue(capacity);
  await host.locator('[name="game"]').selectOption("valorant");
  await host.getByRole("button", { name: "다음", exact: true }).click();
  await host.locator('[name="nickname"]').fill("방장");
  await host.locator('[name="terms_accepted"]').check();
  await host.locator('[name="ai_processing"]').check();
  await expect(
    host.getByRole("button", { name: "만들기", exact: true }),
  ).toBeEnabled();
}

async function createRoom(host: Page, capacity = "2") {
  return (await createRoomInvites(host, capacity)).url;
}

async function createRoomInvites(host: Page, capacity = "2") {
  await fillRoom(host, capacity);
  const created = host.waitForResponse((r) => isEntryPost(r.request()));
  await host.getByRole("button", { name: "만들기", exact: true }).click();
  await expect(quickCode(host)).toHaveText(/^\d{6}$/);
  const displayed = await quickCode(host).innerText();
  await inviteFromChannel(host);
  const link = host.getByLabel("초대 링크", { exact: true });
  await expect(link).toBeVisible();
  await expect(
    host.getByRole("button", { name: "초대 링크 복사" }),
  ).toBeEnabled();
  const url = await link.inputValue();
  const fixed = new URL((await (await created).json()).invite_url);
  expect(/^\/i\/[A-Za-z0-9_-]+$/.test(fixed.pathname)).toBe(true);
  const code = await host.locator("[data-room-code]").innerText();
  expect(code === displayed).toBe(true);
  const origin = new URL(url).origin;
  const local = new URL(host.url());
  const useLocal =
    ["localhost", "127.0.0.1", "[::1]"].includes(local.hostname) &&
    fixed.origin === "https://ping-pong.tech";
  expect(origin === (useLocal ? local.origin : fixed.origin)).toBe(true);
  const fixedUrl = origin + fixed.pathname;
  const expected = /^\d{6}$/.test(code) ? origin + "/" + code : fixedUrl;
  expect(url === expected).toBe(true);
  return { url, fixedUrl };
}

async function fillGuest(guest: Page) {
  await expect(
    guest.getByText("듀오 연습", { exact: true }).first(),
  ).toBeVisible();
  await expect(guest.locator(".room-banner")).toContainText("발로란트");
  await expect(guest.getByLabel("닉네임")).toHaveCount(1);
  const voice = guest.locator('[name="voice_sample"]');
  await expect(voice).toBeVisible();
  await expect(voice).not.toBeChecked();
  await expect(voice).toHaveAccessibleName(
    /선택 내 목소리로 통역하기.*3초 녹음.*퇴장 시 삭제/,
  );
  await expect(guest.getByLabel("내 언어")).toBeVisible();
  await expect(
    guest.getByRole("button", { name: /^듣기 언어/ }),
  ).toHaveAttribute("aria-expanded", "false");
  await expect(guest.locator('[name="transcript"]')).not.toBeChecked();
  await guest.locator('[name="nickname"]').fill("두번째 사용자");
  await guest.locator('[name="terms_accepted"]').check();
  await guest.locator('[name="ai_processing"]').check();
}

async function join(guest: Page) {
  await fillGuest(guest);
  let joins = 0;
  guest.on("request", (request) => {
    if (request.url().endsWith("/join") && request.method() === "POST") joins++;
  });
  const entry = guest.waitForRequest(isEntryPost);
  await guest.getByRole("button", { name: "임시방 입장", exact: true }).click();
  const body = (await entry).postDataJSON();
  expect(body.speak_lang).toBe(body.listen_lang);
  expect(body.consents).toEqual({
    ai_processing: true,
    voice_sample: false,
    transcript: false,
  });
  await expect(
    guest.getByRole("heading", { name: "듀오 연습", exact: true }),
  ).toBeVisible();
  expect(joins).toBe(1);
  await expect(
    guest.getByRole("button", { name: /새 방 만들기 시연|다른 방 입장 시연/ }),
  ).toHaveCount(0);
  await expect(roomCount(guest)).toContainText("발로란트");
  await expect(quickCode(guest)).toHaveCount(0);
  await expect(guest.getByLabel("초대 링크", { exact: true })).toHaveCount(0);
  await expect(guest.getByRole("heading", { name: "참여자 초대" })).toHaveCount(
    0,
  );
  await expect(
    guest.getByRole("button", { name: "참여자 초대", exact: true }),
  ).toHaveCount(0);
  await expect(
    guest.getByRole("button", { name: "초대", exact: true }),
  ).toHaveCount(0);
  await expect(guest.getByRole("button", { name: "통화 연결" })).toBeVisible();
  await expect(guest.getByText("방장", { exact: true }).first()).toBeVisible();
  await expect(
    guest.getByText("두번째 사용자", { exact: true }).first(),
  ).toBeVisible();
  await expect(guest.getByRole("button", { name: "코드 발급" })).toHaveCount(0);
  await expect(guest.getByRole("button", { name: "채널에 초대" })).toHaveCount(
    0,
  );
}

test("홈에서 설정을 수정한 뒤 한 번만 생성하고 같은 탭에서 방으로 돌아온다", async ({
  page,
}) => {
  let creates = 0;
  let details = 0;
  page.on("request", (request) => {
    if (request.url().endsWith("/rooms") && request.method() === "POST")
      creates++;
    if (
      request.method() === "GET" &&
      /^\/api\/v1\/rooms\/[^/]+$/.test(new URL(request.url()).pathname)
    )
      details++;
  });
  await page.goto("/screens/home");
  await openRoomCreation(page);
  await expect(
    page.getByRole("dialog", { name: "파티 만들기", exact: true }),
  ).toBeVisible();
  await page.getByRole("checkbox", { name: "임시방으로 만들기" }).check();
  await page.getByLabel("방 이름").fill("첫 번째 이름");
  const next = page.getByRole("button", { name: "다음", exact: true });
  await next.click();
  await page.getByLabel("닉네임").fill("방장");
  const language = (group: string, name: string) =>
    page.getByRole("radiogroup", { name: group }).getByRole("radio", { name });
  await language("내 언어", "日本語").check();
  await page.getByRole("button", { name: /^듣기 언어/ }).click();
  await expect(language("듣기 언어", "日本語")).toBeChecked();
  await language("듣기 언어", "English").check();
  await page.locator('[name="transcript"]').check();
  await page.locator('[name="terms_accepted"]').check();
  await page.locator('[name="ai_processing"]').check();
  const creation = page.getByRole("dialog", { name: "임시방 만들기" });
  await expect(creation).toBeVisible();
  await expect(creation.locator('[name="voice_sample"]')).not.toBeChecked();
  await expect(page.getByLabel("닉네임")).toHaveValue("방장");
  await expect(language("듣기 언어", "English")).toBeChecked();
  await expect(page.locator('[name="transcript"]')).toBeChecked();
  await page.getByRole("button", { name: "이전", exact: true }).click();
  await expect(page.getByLabel("방 이름")).toHaveValue("첫 번째 이름");
  await page.getByLabel("방 이름").fill("최종 이름");
  await next.click();
  await expect(page.locator('[name="terms_accepted"]')).toBeChecked();
  await expect(page.locator('[name="ai_processing"]')).toBeChecked();
  await expect(language("내 언어", "日本語")).toBeChecked();
  await expect(language("듣기 언어", "English")).toBeChecked();
  expect(creates).toBe(0);
  const created = page.waitForRequest(isEntryPost);
  await page.getByRole("button", { name: "만들기", exact: true }).click();
  expect((await created).postDataJSON()).toMatchObject({
    speak_lang: "ja",
    listen_lang: "en",
    consents: { ai_processing: true, transcript: true, voice_sample: false },
  });
  const room = page.getByRole("heading", { name: "최종 이름", exact: true });
  await expect(room).toBeVisible();
  // 입장 직후 인증을 마치면 방 상세를 한 번 읽는다.
  expect(creates).toBe(1);
  expect(details).toBe(1);
  const link = page.getByLabel("초대 링크", { exact: true });
  const sidebar = page.getByRole("complementary", { name: "임시방 정보" });
  await page.getByRole("button", { name: "사이드바 접기" }).click();
  await expect(sidebar).toBeHidden();
  await page.getByRole("button", { name: "사이드바 열기" }).click();
  await expect(sidebar).toBeVisible();
  await expect(quickCode(page)).toHaveText(/^\d{6}$/);
  await expect(page.getByText("음성 연결됨", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "마이크", exact: true }),
  ).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByRole("button", { name: "참여자 초대" })).toHaveCount(
    0,
  );
  await page.getByRole("button", { name: "초대", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "참여자 초대" });
  await expect(dialog).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: "초대 링크 복사" }),
  ).toBeEnabled();
  const original = await link.inputValue();
  await dialog.getByRole("button", { name: "코드 재발급" }).click();
  await expect
    .poll(async () => (await link.inputValue()) !== original)
    .toBe(true);
  const code = dialog.locator("[data-room-code]");
  await expect(code).toHaveText(/^\d{6}$/);
  const issued = await code.innerText();
  const issuedLink = new URL(original).origin + "/" + issued;
  expect((await link.inputValue()) === issuedLink).toBe(true);
  const close = dialog.getByRole("button", { name: "닫기" });
  await close.click();
  await expect(link).toBeHidden();
  expect((await quickCode(page).innerText()) === issued).toBe(true);
  await visitDemoHome(page);
  const active = page.getByRole("region", { name: "참여 중인 임시방" });
  await expect(active).toBeVisible();
  await page.keyboard.press("F11");
  await expect(page).toHaveURL(/screens\/home$/);
  await expect(
    active.getByRole("heading", { name: "최종 이름" }),
  ).toBeVisible();
  await active.getByRole("button", { name: "추가 초대" }).click();
  await expect(dialog).toBeVisible();
  expect((await link.inputValue()) === issuedLink).toBe(true);
  expect((await code.innerText()) === issued).toBe(true);
  await close.click();
  await page.getByRole("button", { name: "방 나가기", exact: true }).click();
  const exit = page.getByRole("dialog", { name: "이 방에서 나갈까요?" });
  await exit.getByRole("button", { name: "취소", exact: true }).click();
  await expect(exit).toHaveCount(0);
  await expect(page).toHaveURL(/screens\/home$/);
  await active.getByRole("link", { name: "방으로 돌아가기" }).click();
  await expect(page).toHaveURL(/rooms\/current$/);
  await expect(room).toBeVisible();
  await inviteFromChannel(page);
  expect((await link.inputValue()) === issuedLink).toBe(true);
  expect((await code.innerText()) === issued).toBe(true);
  expect(creates).toBe(1);
});

async function offlineAttempt(page: Page, action: string) {
  let posts = 0;
  page.on("request", (request) => {
    if (
      isEntryPost(request) ||
      (request.method() === "POST" && request.url().endsWith("/invite-code"))
    )
      posts++;
  });
  await page.context().setOffline(true);
  await page.waitForFunction(() => !navigator.onLine);
  await page.getByRole("button", { name: action, exact: true }).click();
  const scope = action.startsWith("코드")
    ? page.getByRole("dialog", { name: "참여자 초대" })
    : page;
  await expect(scope.getByRole("alert")).toContainText(
    "오프라인 상태라 요청을 보내지 않았어요",
  );
  if (action === "임시방 입장") await page.goBack();
  else
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "닫기" })
      .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.context().setOffline(false);
  await page.waitForFunction(() => navigator.onLine);
  return () => posts;
}

for (const action of ["만들기", "임시방 입장"]) {
  test(`오프라인 ${action} 후 홈으로 나가면 연결이 복구돼도 직접 제출할 때만 전송한다`, async ({
    page,
    browser,
  }) => {
    const create = action === "만들기";
    const link = create ? null : await createRoom(await browser.newPage());
    const prepare = async () => {
      if (link) {
        await page.getByLabel("초대 코드").fill(link);
        await page.getByRole("button", { name: "초대 확인" }).click();
        await fillGuest(page);
      } else {
        await openRoomCreation(page);
        await configureRoom(page);
      }
    };
    await page.goto("/screens/home");
    await prepare();
    const posts = await offlineAttempt(page, action);
    await expect(page).toHaveURL(/screens\/home$/);
    await prepare();
    expect(posts()).toBe(0);
    await page.getByRole("button", { name: action, exact: true }).click();
    await expect(page).toHaveURL(/rooms\/current$/);
    expect(posts()).toBe(1);
  });
}

for (const action of ["코드 발급", "코드 재발급"]) {
  test(`오프라인 ${action} 후 창을 닫으면 기존 코드 상태를 유지하고 직접 재시도할 수 있다`, async ({
    page,
  }) => {
    if (action === "코드 발급") {
      // 첫 자동 발급만 거절해 수동 발급 버튼을 노출한다.
      await page.route(
        "**/rooms/*/invite-code",
        (route) =>
          route.fulfill({ status: 429, json: { code: "TOO_MANY_REQUESTS" } }),
        { times: 1 },
      );
      await fillRoom(page);
      await page.getByRole("button", { name: "만들기", exact: true }).click();
      await expect(
        page.getByRole("button", { name: "코드 발급 재시도" }),
      ).toBeVisible();
      await inviteFromChannel(page);
    } else await createRoom(page);
    const code = page.locator("[data-room-code]");
    if (action === "코드 재발급") await expect(code).toHaveText(/^\d{6}$/);
    const before = await code.innerText();
    const posts = await offlineAttempt(page, action);
    await inviteFromChannel(page);
    expect((await code.innerText()) === before).toBe(true);
    expect(posts()).toBe(0);
    await page.getByRole("button", { name: action, exact: true }).click();
    await expect
      .poll(async () => {
        const next = await code.innerText();
        return /^\d{6}$/.test(next) && next !== before;
      })
      .toBe(true);
    expect(posts()).toBe(1);
  });
}

for (const [action, loseSession] of [
  ["만들기", false],
  ["만들기", true],
  ["임시방 입장", false],
] as const) {
  const scenario = loseSession
    ? "세션까지 잃으면 다른 게스트의 복구를 거절한다"
    : "재확인과 새로고침, 재진입으로 중복 요청하지 않는다";
  test(`${action} 성공 응답 유실 후 ${scenario}`, async ({
    page,
    browser,
    request,
  }) => {
    const creating = action === "만들기";
    const host = creating ? null : await browser.newPage();
    const arrivals: {
      participant: { participant_id: string };
      count: number;
    }[] = [];
    if (host) {
      let authenticated = false;
      host.on("websocket", (socket) => {
        if (!new URL(socket.url()).pathname.startsWith("/ws/rooms/")) return;
        socket.on("framereceived", ({ payload }) => {
          const event = JSON.parse(payload.toString());
          if (event.type === "auth.ok") authenticated = true;
          if (event.type === "participant.joined") arrivals.push(event.data);
        });
      });
      const url = await createRoom(host);
      await expect.poll(() => authenticated).toBe(true);
      await host
        .getByRole("dialog")
        .getByRole("button", { name: "닫기" })
        .click();
      await page.goto(url);
      await fillGuest(page);
    } else {
      await fillRoom(page);
    }

    const received = Promise.withResolvers<APIResponse>();
    const ids: string[] = [];
    let sessionRequested = false;
    await page.route("**/api/v1/**", async (route) => {
      const post = route.request();
      if (
        post.method() === "POST" &&
        new URL(post.url()).pathname === "/api/v1/guest-sessions"
      )
        sessionRequested = true;
      if (!isEntryPost(post)) return route.continue();
      ids.push(post.postDataJSON().request_id);
      if (ids.length > 1) return route.continue();
      // 사전 발급 쿠키는 전달하되 첫 입장 응답의 쿠키는 브라우저에 돌려주지 않는다.
      const headers = await post.allHeaders();
      const session = (await page.context().cookies(post.url())).find(
        (cookie) => cookie.name === "SESSION",
      );
      if (session) headers.cookie = `SESSION=${session.value}`;
      received.resolve(request.fetch(post, { headers }));
      await received.promise;
      await route.abort("connectionreset");
    });
    const submit = page.getByRole("button", { name: action, exact: true });
    await submit.click();
    const response = await received.promise;
    expect(response.status()).toBe(201);
    const { room_id, room_token, participant_id } = await response.json();
    if (host) {
      await expect.poll(() => arrivals.length).toBe(1);
      expect(arrivals[0].participant.participant_id === participant_id).toBe(
        true,
      );
      expect(arrivals[0].count).toBe(2);
      // 주기적인 조회를 기다리지 않고 입장 알림이 화면에 반영돼야 한다.
      await expect(roomCount(host)).toContainText("2 / 2명", { timeout: 3000 });
    }
    const detail = await request.get(`/api/v1/rooms/${room_id}`, {
      headers: { Authorization: `Bearer ${room_token}` },
    });
    expect(detail.status()).toBe(200);
    const room = await detail.json();
    expect(room.my_participant_id === participant_id).toBe(true);
    expect(room.participants.length).toBe(creating ? 1 : 2);
    await expect(page.getByRole("alert")).toContainText(
      "결과를 확인할 수 없어요",
    );
    const hasSession = (await page.context().cookies()).some(
      (c) => c.name === "SESSION",
    );
    expect(sessionRequested).toBe(creating);
    expect(hasSession).toBe(true);
    if (loseSession) await page.context().clearCookies();
    await page.keyboard.press("Enter");
    await page.getByRole("button", { name: "입력 내용 다시 보기" }).click();
    await expect(page.locator('[name="nickname"]')).toHaveValue(
      creating ? "방장" : "두번째 사용자",
    );
    const warning = page.getByRole("status").filter({
      hasText: creating ? "이전 방 생성 결과" : "이전 입장 결과",
    });
    await expect(warning).toBeVisible();
    await submit.click();
    const confirm = page.getByRole("button", {
      name: creating ? "그래도 방 만들기" : "그래도 입장하기",
    });
    await expect(confirm).toBeVisible();
    await expect(
      page.getByRole("button", { name: "취소", exact: true }),
    ).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(confirm).toBeHidden();
    await expect(warning).toBeVisible();

    const entry = page.url();
    await page.reload();
    await expect(warning).toBeVisible();
    if (creating) {
      await configureRoom(page);
      await submit.click();
      await expect(confirm).toBeVisible();
    } else {
      await expect(page.locator(".room-banner")).toContainText("2/2");
      await expect(
        page.getByRole("button", { name: "빈자리 다시 확인" }),
      ).toBeVisible();
    }
    await page.goto("/screens/home");
    if (creating) {
      await openRoomCreation(page);
    } else {
      await page.getByLabel("초대 코드").fill(entry);
      await page.getByRole("button", { name: "초대 확인" }).click();
    }
    await expect(warning).toBeVisible();
    expect(ids.length).toBe(1);
    if (creating) {
      await configureRoom(page);
    } else {
      await page.getByRole("button", { name: "이전 입장 다시 시도" }).click();
      await fillGuest(page);
    }
    await submit.click();
    await expect(confirm).toBeVisible();
    expect(ids.length).toBe(1);
    const result = page.waitForResponse((r) => isEntryPost(r.request()));
    await confirm.click();
    const retry = await result;
    expect(ids.length).toBe(2);
    expect(!!ids[0] && ids[0] === ids[1]).toBe(true);
    if (loseSession) {
      // 생성할 때 사용한 세션이 없으면 다른 게스트에게 첫 방의 권한을 주지 않는다.
      expect(retry.status()).toBe(403);
      const denied = await retry.json();
      expect(denied.code).toBe("FORBIDDEN");
      expect("room_token" in denied || "livekit_token" in denied).toBe(false);
      return;
    }
    expect(retry.status()).toBe(201);
    const recovered = await retry.json();
    expect(
      recovered.room_id === room_id &&
        recovered.participant_id === participant_id,
    ).toBe(true);
    await expect(page).toHaveURL(/rooms\/current$/);
    const previous = await request.get(`/api/v1/rooms/${room_id}`, {
      headers: { Authorization: `Bearer ${room_token}` },
    });
    expect(previous.status()).toBe(401);
    const current = await request.get(`/api/v1/rooms/${room_id}`, {
      headers: { Authorization: `Bearer ${recovered.room_token}` },
    });
    expect(current.status()).toBe(200);
    const active = await current.json();
    expect(active.my_participant_id === participant_id).toBe(true);
    expect(active.participants.length).toBe(room.participants.length);
    if (host) expect(arrivals).toHaveLength(1);
    expect(ids.length).toBe(2);
  });
}

// 서버의 201은 그대로 전달하되 화면을 벗어난 뒤 브라우저에 도착하게 한다.
async function delayEntry(page: Page, pattern: string) {
  const received = Promise.withResolvers<number>();
  const release = Promise.withResolvers<void>();
  await page.route(pattern, async (route) => {
    const response = await route.fetch();
    received.resolve(response.status());
    await release.promise;
    await route.fulfill({ response });
  });
  return { status: received.promise, release: release.resolve };
}

test("생성 응답 전에 홈으로 돌아가도 확정된 방을 다시 열 수 있다", async ({
  page,
}) => {
  await page.goto("/screens/home");
  await openRoomCreation(page);
  await configureRoom(page);
  const creation = await delayEntry(page, "**/api/v1/rooms");
  await page.getByRole("button", { name: "만들기", exact: true }).click();
  expect(await creation.status).toBe(201);
  await page.goBack();
  await expect(page).toHaveURL(/screens\/home$/);
  creation.release();
  await page.getByRole("link", { name: "방으로 돌아가기" }).click();
  await expect(
    page.getByRole("heading", { name: "듀오 연습", exact: true }),
  ).toBeVisible();
  await inviteFromChannel(page);
  await expect(page.getByLabel("초대 링크", { exact: true })).toBeVisible();
});

test("입장 요청 뒤 홈에서 입력한 다른 코드는 늦은 성공 응답이 지우지 않는다", async ({
  page,
  browser,
}) => {
  const link = await createRoom(page);
  const guest = await browser.newPage();
  await guest.goto("/screens/home");
  const input = guest.getByLabel("초대 코드");
  await input.fill(link);
  await guest.getByRole("button", { name: "초대 확인" }).click();
  await fillGuest(guest);
  const entry = await delayEntry(guest, "**/api/v1/invites/*/join");
  await guest.getByRole("button", { name: "임시방 입장" }).click();
  expect(await entry.status).toBe(201);
  await guest.goBack();
  await input.fill("012345");
  entry.release();
  await expect(
    guest.getByRole("link", { name: "방으로 돌아가기" }),
  ).toBeVisible();
  await expect(input).toHaveValue("012-345");
});

test("새 브라우저에서 복사한 초대 링크로 입장하고 만석이면 다음 입장을 막는다", async ({
  page,
  browser,
  context,
}) => {
  const link = await createRoom(page);
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.getByRole("button", { name: "초대 링크 복사" }).click();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied === link).toBe(true);
  const guest = await browser.newPage();
  await guest.goto(copied);
  const third = await browser.newPage();
  await third.goto(copied);
  await fillGuest(third);
  await join(guest);
  const button = (name: string) =>
    guest.getByRole("button", { name, exact: true });
  await button("통화 연결").click();
  await expect(guest.getByText("음성 연결됨")).toBeVisible();
  await expect(button("마이크")).toHaveAttribute("aria-pressed", "false");
  await openConsent(guest);
  const recording = guest.getByRole("switch", {
    name: "현재 방 대화 기록 동의",
  });
  await expect(recording).not.toBeChecked();
  for (const checked of [true, false]) {
    const pending = guest.waitForResponse(
      (response) =>
        response.url().endsWith("/participants/me/consents") &&
        response.request().method() === "PUT",
    );
    await recording.click();
    const updated = await pending;
    expect(updated.status()).toBe(200);
    expect(updated.request().postDataJSON().transcript).toBe(checked);
    expect((await updated.json()).transcript).toBe(checked);
    await expect(recording).toBeChecked({ checked });
  }
  await guest.getByRole("dialog").getByRole("button", { name: "닫기" }).click();
  await visitDemoHome(guest);
  await expect(guest.getByText(/홈에서도 통화가 이어져요/)).toBeVisible();
  await guest.getByRole("link", { name: "방으로 돌아가기" }).click();
  await expect(guest.getByText("음성 연결됨")).toBeVisible();
  await button("통화만 종료").click();
  await expect(button("통화 연결")).toBeVisible();
  await expect(button("마이크")).toHaveCount(0);
  await expect(roomCount(guest)).toContainText("2 / 2명");
  await expect(guest.locator(".cr-members li")).toHaveCount(0);
  await third.getByRole("button", { name: "임시방 입장", exact: true }).click();
  await expect(third.getByRole("alert")).toContainText("가득");
  await third.getByRole("button", { name: "빈자리 다시 확인" }).click();
  await expect(third.locator(".room-banner")).toContainText("2/2");
  await expect(third.getByRole("button", { name: "임시방 입장" })).toHaveCount(
    0,
  );
  await page.getByRole("dialog").getByRole("button", { name: "닫기" }).click();
  await expect(roomCount(page)).toContainText("2 / 2명", { timeout: 10000 });
  await expect(page.locator(".cr-list").getByText("두번째 사용자")).toHaveCount(
    0,
  );
  const top = page.getByRole("button", { name: "초대", exact: true });
  await expect(top).toHaveCount(1);
  await expect(
    page.getByRole("button", { name: "참여자 초대", exact: true }),
  ).toHaveCount(0);
  await top.click();
  await expect(page.getByRole("dialog", { name: "참여자 초대" })).toBeVisible();
  await third.reload();
  await expect(
    third.getByText(/만석|가득|정원이 찼|빈자리가 없/).first(),
  ).toBeVisible();
});

test("기록 동의 저장이 거절돼도 기존 상태를 유지하고 재시도와 철회 시 복제 동의를 보존한다", async ({
  page,
  browser,
}) => {
  const url = await createRoom(page);
  const guest = await browser.newPage();
  await guest.goto(url);
  await fillGuest(guest);
  const joined = guest.waitForResponse("**/invites/*/join");
  await guest.getByRole("button", { name: "임시방 입장", exact: true }).click();
  const entry = await joined;
  expect(entry.request().postDataJSON().consents.voice_sample).toBe(false);
  const { room_id, room_token } = await entry.json();
  await expect(guest).toHaveURL(/rooms\/current$/);
  // 등록된 음성 없이도 동의 보존을 검사하도록 입장 뒤 R029로 사전 동의를 준비한다.
  const grant = await guest.request.put(
    `/api/v1/rooms/${room_id}/participants/me/consents`,
    {
      headers: { Authorization: `Bearer ${room_token}` },
      data: { ai_processing: true, voice_sample: true, transcript: false },
    },
  );
  expect(grant.status()).toBe(200);
  const resumed = guest.waitForResponse("**/room-sessions/resume");
  await guest.reload();
  const accept = guest.getByRole("button", { name: "여기서 이어가기" });
  await expect(
    accept.or(guest.getByRole("heading", { name: "듀오 연습" })),
  ).toBeVisible();
  if (await accept.isVisible()) await accept.click();
  expect((await resumed).status()).toBe(200);
  await openConsent(guest);
  const toggle = guest.getByRole("switch", { name: "현재 방 대화 기록 동의" });
  const path = "**/participants/me/consents";
  await guest.route(
    path,
    (route) =>
      route.continue({
        headers: { ...route.request().headers(), authorization: undefined },
      }),
    { times: 1 },
  );
  const rejected = guest.waitForResponse(path);
  await toggle.click();
  expect((await rejected).status()).toBe(401);
  await expect(guest.getByRole("dialog").getByRole("alert")).toBeVisible();
  await expect(toggle).not.toBeChecked();
  for (const transcript of [true, false]) {
    const pending = guest.waitForResponse(path);
    await toggle.click();
    const saved = await pending;
    expect(saved.status()).toBe(200);
    const expected = { voice_sample: true, transcript };
    expect(saved.request().postDataJSON()).toMatchObject(expected);
    expect(await saved.json()).toMatchObject(expected);
    await expect(toggle).toBeChecked({ checked: transcript });
  }
  await guest.close();
});

test("재발급한 숫자 링크와 코드가 일치하고 고정 링크는 계속 유효하다", async ({
  page,
  browser,
  context,
}) => {
  const { fixedUrl } = await createRoomInvites(page);
  const code = page.locator("[data-room-code]");
  await expect(code).toHaveText(/^\d{6}$/);
  const old = await code.innerText();
  await page.getByRole("button", { name: "코드 재발급", exact: true }).click();
  await expect(code).not.toHaveText(old);
  await expect(code).toHaveText(/^\d{6}$/);
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page
    .getByRole("button", { name: "초대 코드 복사", exact: true })
    .click();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied === (await code.innerText())).toBe(true);
  const input = page.getByLabel("초대 링크", { exact: true });
  expect(
    (await input.inputValue()) === new URL(fixedUrl).origin + "/" + copied,
  ).toBe(true);
  const fixedCode = new URL(fixedUrl).pathname.slice(3);
  expect(
    (await page.request.get("/api/v1/invites/" + fixedCode)).status(),
  ).toBe(200);
  const guest = await browser.newPage();
  await guest.goto("/screens/home");
  const enter = guest.getByRole("button", { name: "초대 확인" });
  await guest.locator("[data-code]").fill(old);
  await enter.click();
  await expect(guest.getByText(/만료/).first()).toBeVisible();
  await guest.locator("[data-code]").fill(copied);
  await enter.click();
  await join(guest);
  await visitDemoHome(guest);
  expect((await guest.getByLabel("초대 코드").inputValue()) === "").toBe(true);
  await expect(
    guest.getByRole("link", { name: "방으로 돌아가기" }),
  ).toBeVisible();
  await expect(guest.getByRole("button", { name: "추가 초대" })).toHaveCount(0);
});

test("서버가 잘못된 정원과 인증 누락을 거부하면 입력을 고치거나 다시 확인할 수 있다", async ({
  page,
}) => {
  await fillRoom(page);
  // 요청만 바꿔 서버의 실제 오류 응답과 화면 복구를 함께 확인한다.
  await page.route(
    "**/api/v1/rooms",
    (route) =>
      route.continue({
        postData: JSON.stringify({
          ...route.request().postDataJSON(),
          capacity: 1,
        }),
      }),
    { times: 1 },
  );
  const submit = page.getByRole("button", { name: "만들기", exact: true });
  await submit.click();
  await expect(page.getByRole("alert")).toContainText("입력");
  for (const suffix of ["*", "*/invite-code"]) {
    await page.route("**/api/v1/rooms/" + suffix, (route) =>
      route.continue({
        headers: { ...route.request().headers(), authorization: "" },
      }),
    );
  }
  await submit.click();
  await expect(page.getByRole("alert")).toContainText("만료");
  await page.unroute("**/api/v1/rooms/*");
  // 만료를 수동으로 확인하다가 서버가 잠시 실패해도 다른 코드로 입장할 수 있다.
  await page.route("**/api/v1/rooms/*", failDetailOnce, { times: 1 });
  const unavailable = waitForDetail(page);
  await page.getByRole("button", { name: "다시 확인" }).click();
  expect((await unavailable).status()).toBe(500);
  await expect(
    page.getByRole("button", { name: "초대 코드 입력" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "다시 확인" }).click();
  await inviteFromChannel(page);
  const issue = page.getByRole("button", { name: "코드 발급", exact: true });
  const verified = waitForDetail(page);
  await issue.click();
  expect((await verified).status()).toBe(200);
  await expect(
    page.getByRole("dialog", { name: "참여자 초대" }).getByRole("alert"),
  ).toContainText("코드를 발급하지 못했어요");
  await page.unroute("**/api/v1/rooms/*/invite-code");
  await issue.click();
  await expect(page.locator("[data-room-code]")).toHaveText(/^\d{6}$/);
});

test("소켓 재연결 뒤 조회 권한이 없으면 입장 알림이 와도 초대 정보를 숨기고 코드 입력으로 돌아간다", async ({
  page,
  browser,
}) => {
  const disconnect = Promise.withResolvers<() => Promise<void>>();
  let authenticated = 0;
  let joined = false;
  await page.routeWebSocket("**/ws/rooms/*", (socket) => {
    const server = socket.connectToServer();
    server.onMessage((message) => {
      const { type } = JSON.parse(message.toString());
      if (type === "auth.ok") {
        authenticated++;
        disconnect.resolve(async () => {
          await socket.close({ code: 1012 });
          await server.close();
        });
      }
      if (type === "participant.joined") joined = true;
      socket.send(message);
    });
  });
  const url = await createRoom(page);
  const close = await disconnect.promise;
  // 401을 받은 소켓은 즉시 종료되므로 재조회 도중 먼저 입장 이벤트를 수신한다.
  const detail = "**/api/v1/rooms/*";
  const querying = Promise.withResolvers<void>();
  const resume = Promise.withResolvers<void>();
  await page.route(detail, async (route) => {
    const response = await route.fetch({
      headers: { ...route.request().headers(), authorization: undefined },
    });
    querying.resolve();
    await resume.promise;
    await route.fulfill({ response });
  });
  const denied = page.waitForResponse(detail);
  await close();
  await querying.promise;
  expect(authenticated).toBe(2);
  const guest = await browser.newPage();
  await guest.goto(url);
  await join(guest);
  await expect.poll(() => joined).toBe(true);
  resume.resolve();
  expect((await denied).status()).toBe(401);
  await expect(page.getByRole("alert")).toContainText("만료");
  await expect(page.getByLabel("초대 링크", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "초대 코드 입력" }).click();
  await expect(page).toHaveURL(/\/screens\/code$/);
  await guest.close();
});

test("재발급 성공 응답이 끊기면 만료된 코드를 숨기고 연결 복구 후 새 코드만 보여 준다", async ({
  page,
  context,
  request,
}) => {
  const { fixedUrl } = await createRoomInvites(page);
  const code = page.locator("[data-room-code]");
  const copy = page.getByRole("button", {
    name: "초대 코드 복사",
    exact: true,
  });
  await expect(copy).toBeVisible();
  const old = await code.innerText();
  expect(/^\d{6}$/.test(old)).toBe(true);

  let next = "";
  let posts = 0;
  await page.route("**/api/v1/rooms/*/invite-code", async (route) => {
    if (++posts > 1) return route.abort();
    const response = await route.fetch();
    expect(response.status()).toBe(200);
    next = (await response.json()).room_code;
    await context.setOffline(true);
    await page.waitForFunction(() => !navigator.onLine);
    await route.abort("connectionreset");
  });
  try {
    await page.getByRole("button", { name: "코드 재발급" }).click();
    await expect(
      page.getByRole("dialog", { name: "참여자 초대" }).getByRole("alert"),
    ).toBeVisible();
    expect(/^\d{6}$/.test(next) && next !== old).toBe(true);
    // 페이지와 분리된 요청으로 서버가 이전 코드만 만료시켰는지 확인한다.
    expect((await request.get("/api/v1/invites/" + old)).status()).toBe(410);
    expect((await code.allTextContents()).includes(old)).toBe(false);
    await expect(copy).toBeHidden();
    const input = page.getByLabel("초대 링크", { exact: true });
    expect((await input.inputValue()) === fixedUrl).toBe(true);
  } finally {
    await context.setOffline(false);
  }
  await expect
    .poll(async () => (await code.innerText()) === next, { timeout: 10000 })
    .toBe(true);
  await expect(copy).toBeVisible();
  const restored = await page
    .getByLabel("초대 링크", { exact: true })
    .inputValue();
  expect(restored === new URL(fixedUrl).origin + "/" + next).toBe(true);
  expect(posts).toBe(1);
});

test("코드 재발급에 실패해도 마지막으로 발급한 유효한 코드를 표시한다", async ({
  page,
}) => {
  await createRoom(page);
  const code = page.locator("[data-room-code]");
  const reissue = page.getByRole("button", {
    name: "코드 재발급",
    exact: true,
  });
  await expect(code).toHaveText(/^\d{6}$/);
  const old = await code.innerText();
  await reissue.click();
  await expect(code).not.toHaveText(old);
  await expect(code).toHaveText(/^\d{6}$/);
  const current = await code.innerText();
  await page.route(
    "**/api/v1/rooms/*/invite-code",
    (route) =>
      route.continue({
        headers: { ...route.request().headers(), authorization: "" },
      }),
    { times: 1 },
  );
  const verified = waitForDetail(page);
  await reissue.click();
  expect((await verified).status()).toBe(200);
  await expect(page.getByRole("alert")).toContainText(
    "코드를 발급하지 못했어요",
  );
  // 재발급 거절 뒤에도 이미 취소된 코드를 보여 주면 안 된다.
  expect((await code.innerText()) === old).toBe(false);
  await expect
    .poll(async () => (await code.innerText()) === current, { timeout: 3000 })
    .toBe(true);
});

test("코드 재발급과 방 조회가 모두 거절되면 명단과 초대를 숨기고 재입장을 안내한다", async ({
  page,
}) => {
  await createRoom(page);
  const code = page.locator("[data-room-code]");
  await expect(code).toHaveText(/^\d{6}$/);
  const methods: string[] = [];
  for (const path of ["*/invite-code", "*"]) {
    await page.route("**/api/v1/rooms/" + path, (route) => {
      methods.push(route.request().method());
      return route.continue({
        headers: { ...route.request().headers(), authorization: undefined },
      });
    });
  }
  const verified = waitForDetail(page);
  await page.getByRole("button", { name: "코드 재발급" }).click();
  expect((await verified).status()).toBe(401);
  await expect(
    page.getByRole("button", { name: "초대 코드 입력" }),
  ).toBeVisible();
  await expect(page.getByLabel("초대 링크", { exact: true })).toHaveCount(0);
  await expect(code).toHaveCount(0);
  await expect(page.locator(".cr-members li")).toHaveCount(0);
  expect(methods).toEqual(["POST", "GET"]);
});

test("같은 탭에서 새 방은 차단하고 기존 링크는 재입장 없이 현재 방으로 연결한다", async ({
  page,
}) => {
  const link = await createRoom(page);
  await page.getByRole("dialog").getByRole("button", { name: "닫기" }).click();
  let posts = 0;
  page.on("request", (request) => {
    if (request.method() === "POST") posts++;
  });
  await visitDemoHome(page);
  await openRoomCreation(page);
  const dialog = page.getByRole("dialog", {
    name: "이미 참여 중인 방이 있어요",
  });
  await expect(dialog).toBeVisible();
  await expect(page.locator('[name="room"]')).toHaveCount(0);
  await dialog.getByRole("link", { name: "현재 방으로 돌아가기" }).click();
  await visitDemoHome(page);
  const active = page.getByRole("region", { name: "참여 중인 임시방" });
  await expect(
    active.getByRole("heading", { name: "듀오 연습" }),
  ).toBeVisible();
  let details = 0;
  page.on("request", (request) => {
    if (
      request.method() === "GET" &&
      /^\/api\/v1\/rooms\/[^/]+$/.test(new URL(request.url()).pathname)
    )
      details++;
  });
  await page.getByLabel("초대 코드").fill(link);
  await page.getByRole("button", { name: "초대 확인" }).click();
  await expect(page).toHaveURL(/rooms\/current$/);
  await expect(quickCode(page)).toBeVisible();
  await expect(dialog).toHaveCount(0);
  expect(details).toBe(0);
  expect(posts).toBe(0);

  await visitDemoHome(page);
  await expect(
    active.getByRole("heading", { name: "듀오 연습" }),
  ).toBeVisible();
  // 이전 캐시의 유효 시간(1초)이 지나도 소켓 연결 중에는 복귀만으로 조회하지 않는다.
  await page.waitForTimeout(1500);
  details = 0;
  await page.getByLabel("초대 코드").fill(link);
  await page.getByRole("button", { name: "초대 확인" }).click();
  await expect(page).toHaveURL(/rooms\/current$/);
  await expect(quickCode(page)).toBeVisible();
  await expect(dialog).toHaveCount(0);
  expect(details).toBe(0);
  expect(posts).toBe(0);
});

function isDetail(response: Response) {
  return (
    response.request().method() === "GET" &&
    /^\/api\/v1\/rooms\/[^/]+$/.test(new URL(response.url()).pathname)
  );
}

function waitForDetail(tab: Page) {
  return tab.waitForResponse(isDetail, { timeout: 10000 });
}

function failDetailOnce(route: Route) {
  return route.fulfill({ status: 500, json: { code: "INTERNAL_ERROR" } });
}

async function sessionCookie(page: Page) {
  return (await page.context().cookies()).find((c) => c.name === "SESSION")
    ?.value;
}

async function expectRoomTokenOnly(request: Request, token: string) {
  const authorization = await request.headerValue("authorization");
  expect(Boolean(token) && authorization === `Bearer ${token}`).toBe(true);
  expect((await request.headerValue("cookie")) === null).toBe(true);
}

test("로그인 화면 숫자 초대는 만석이 된 뒤에도 같은 게스트로 복구하고 기록 동의를 변경한다", async ({
  page,
  browser,
}) => {
  const [created, detail, issued] = await Promise.all([
    page.waitForResponse("**/api/v1/rooms"),
    waitForDetail(page),
    page.waitForResponse("**/rooms/*/invite-code"),
    createRoom(page),
  ]);
  const { room_token } = await created.json();
  const session = await sessionCookie(page);
  expect(Boolean(session)).toBe(true);
  expect(issued.request().method()).toBe("POST");
  for (const result of [issued, detail]) {
    expect(result.ok()).toBe(true);
    await expectRoomTokenOnly(result.request(), room_token);
  }
  expect((await sessionCookie(page)) === session).toBe(true);
  const code = page.locator("[data-room-code]");
  await expect(code).toHaveText(/^\d{6}$/);
  const guest = await browser.newPage();
  const digits = await code.innerText();
  const attempts: string[] = [];
  let demoCalls = 0;
  guest.on("request", (request) => {
    if (isEntryPost(request)) attempts.push(request.postDataJSON().request_id);
    if (request.url().includes("/guest-consents")) demoCalls++;
  });
  await guest.goto("/screens/code");
  await guest.getByLabel("초대 코드").fill(digits);
  await guest.getByRole("button", { name: "초대 확인" }).click();
  await guest.getByLabel("닉네임").fill("손님");
  const submit = guest.getByRole("button", { name: /필수 항목 모두/ });
  let original:
    { room_id: string; participant_id: string; room_token: string } | undefined;
  await guest.route(
    "**/invites/*/join",
    async (route) => {
      const result = await route.fetch();
      expect(result.status()).toBe(201);
      original = await result.json();
      await route.abort("connectionreset");
    },
    { times: 1 },
  );
  await submit.click();
  await expect(guest.getByRole("alert")).toContainText("확인하지 못했어요");
  await guest.reload();
  await expect(guest).toHaveURL(/screens\/code$/);
  await expect(guest.getByRole("status")).toContainText(
    "초대 코드를 다시 입력해 주세요.",
  );
  await expect(guest.getByLabel("닉네임")).toBeHidden();
  await expect(submit).toBeHidden();
  await guest.getByLabel("초대 코드").fill(digits);
  await guest.getByRole("button", { name: "초대 확인" }).click();
  await guest.getByLabel("닉네임").fill("손님");
  expect(attempts.length).toBe(1);
  const response = guest.waitForResponse("**/invites/*/join");
  await submit.click();
  const retry = await response;
  expect(retry.status()).toBe(201);
  expect(attempts.length).toBe(2);
  expect(!!attempts[0] && attempts[0] === attempts[1]).toBe(true);
  expect(demoCalls).toBe(0);
  const recovered = await retry.json();
  expect(
    !!original &&
      original.room_id === recovered.room_id &&
      original.participant_id === recovered.participant_id &&
      original.room_token !== recovered.room_token,
  ).toBe(true);
  await expect(guest).toHaveURL(/rooms\/current$/);
  await expect(
    guest.getByRole("heading", { name: "듀오 연습", exact: true }),
  ).toBeVisible();
  await openConsent(guest);
  const consent = guest.getByRole("switch", { name: "현재 방 대화 기록 동의" });
  const result = guest.waitForResponse("**/participants/me/consents");
  await consent.click();
  expect((await result).status()).toBe(200);
  await expect(consent).toBeChecked();
});

test("숫자 초대 제출 전 새로고침 후 다시 입장하고 방으로 돌아와 기록 동의를 철회한다", async ({
  page,
  browser,
}) => {
  await createRoom(page);
  const code = page.locator("[data-room-code]");
  await expect(code).toHaveText(/^\d{6}$/);
  const digits = await code.innerText();
  const guest = await browser.newPage();
  let entries = 0;
  let demoCalls = 0;
  guest.on("request", (request) => {
    if (isEntryPost(request)) entries++;
    if (request.url().includes("/guest-consents")) demoCalls++;
  });
  const button = (name: string) =>
    guest.getByRole("button", { name, exact: true });
  const submit = guest.getByRole("button", { name: /필수 항목 모두/ });
  async function confirmCode() {
    await guest.getByLabel("초대 코드").fill(digits);
    await button("초대 확인").click();
    await expect(guest).toHaveURL(/screens\/code-ok$/);
    await expect(submit).toBeVisible();
  }
  await guest.goto("/screens/code");
  await confirmCode();
  await guest.reload();
  await expect(guest).toHaveURL(/screens\/code$/);
  await expect(guest.getByLabel("닉네임")).toBeHidden();
  await expect(submit).toBeHidden();
  expect(entries).toBe(0);
  expect(demoCalls).toBe(0);

  await confirmCode();
  await guest.getByLabel("닉네임").fill("손님");
  const [joined] = await Promise.all([
    guest.waitForResponse("**/invites/*/join"),
    submit.click(),
  ]);
  expect(joined.status()).toBe(201);
  const { room_id, room_token } = await joined.json();
  await expect(guest).toHaveURL(/rooms\/current$/);
  await expect(
    guest.getByRole("heading", { name: "듀오 연습", exact: true }),
  ).toBeVisible();
  await openConsent(guest);
  const consent = guest.getByRole("switch", { name: "현재 방 대화 기록 동의" });
  async function changeConsent(checked: boolean) {
    await expect(consent).toBeChecked({ checked: !checked });
    const [response] = await Promise.all([
      guest.waitForResponse("**/participants/me/consents"),
      consent.click(),
    ]);
    const request = response.request();
    expect(request.method()).toBe("PUT");
    expect(
      new URL(request.url()).pathname ===
        `/api/v1/rooms/${room_id}/participants/me/consents`,
    ).toBe(true);
    const auth = await request.headerValue("authorization");
    expect(!!room_token && auth === `Bearer ${room_token}`).toBe(true);
    expect(request.postDataJSON().transcript).toBe(checked);
    expect(response.status()).toBe(200);
    expect((await response.json()).transcript).toBe(checked);
    await expect(consent).toBeChecked({ checked });
  }
  await changeConsent(true);
  await guest.getByRole("dialog").getByRole("button", { name: "닫기" }).click();
  await visitDemoHome(guest);
  await guest.getByRole("link", { name: "방으로 돌아가기" }).click();
  await openConsent(guest);
  await changeConsent(false);
  await guest.getByRole("dialog").getByRole("button", { name: "닫기" }).click();
  await openConsent(guest);
  await expect(consent).toBeVisible();
  await expect(consent).not.toBeChecked();
  expect(entries).toBe(1);
  expect(demoCalls).toBe(0);
});

test("숫자 초대 방과 시연 스쿼드를 오가도 대화 기록 동의와 저장 대상이 섞이지 않는다", async ({
  page,
  browser,
}) => {
  await createRoom(page);
  const code = page.locator("[data-room-code]");
  await expect
    .poll(async () => /^\d{6}$/.test(await code.innerText()))
    .toBe(true);
  const guest = await browser.newPage();
  const button = (name: string) =>
    guest.getByRole("button", { name, exact: true });
  const submit = guest.getByRole("button", { name: /필수 항목 모두/ });
  const consent = guest.getByRole("switch", { name: "현재 방 대화 기록 동의" });
  async function enterCode(value: string) {
    await guest.getByLabel("초대 코드").fill(value);
    await button("초대 확인").click();
    await guest.getByLabel("닉네임").fill("손님");
    await submit.click();
  }
  async function openPrivacy() {
    await guest.locator('[data-ui="settings"]').first().click();
    await button("개인정보와 차단").click();
    await expect(consent).toBeVisible();
  }
  await guest.goto("/screens/code");
  const [joined] = await Promise.all([
    guest.waitForResponse("**/invites/*/join"),
    enterCode(await code.innerText()),
  ]);
  expect(joined.status()).toBe(201);
  const { room_id, room_token } = await joined.json();
  await expect(guest).toHaveURL(/rooms\/current$/);
  await expect(
    guest.getByRole("heading", { name: "듀오 연습", exact: true }),
  ).toBeVisible();
  const real: Request[] = [];
  const demo: Request[] = [];
  guest.on("request", (request) => {
    if (request.method() !== "PUT") return;
    const path = new URL(request.url()).pathname;
    if (path.endsWith("/participants/me/consents")) real.push(request);
    if (path.startsWith("/api/v1/guest-consents/")) demo.push(request);
  });
  // 시연 스쿼드의 코드는 홈에서 서버에 들어가야 입력할 수 있다.
  await visitDemoHome(guest);
  await guest.getByRole("button", { name: "서버 입장" }).first().click();
  await guest.getByRole("link", { name: "코드로 입장", exact: true }).click();
  await enterCode("7K2-M9Q");
  await expect(guest).toHaveURL(/guest-board$/);
  await guest.locator('[data-listing="5"].server-party .join-voice').click();
  await expect(guest).toHaveURL(/guest-check$/);
  const [receipt] = await Promise.all([
    guest.waitForResponse("**/api/v1/guest-consents"),
    submit.click(),
  ]);
  expect(receipt.status()).toBe(200);
  const { entry_id } = await receipt.json();
  await expect(guest.locator(".sy-head")).toContainText("스쿼드 1");
  await openPrivacy();
  await expect(consent).not.toBeChecked();
  await consent.click();
  await expect(consent).toBeChecked();
  expect(real.length).toBe(0);
  expect(demo.length).toBe(1);
  expect(
    new URL(demo[0].url()).pathname ===
      `/api/v1/guest-consents/${entry_id}/transcript`,
  ).toBe(true);
  expect(demo[0].postDataJSON().transcript).toBe(true);

  await button("설정 닫기").click();
  await guest.getByRole("link", { name: "참여 중인 파티로 돌아가기" }).click();
  await expect(guest).toHaveURL(/rooms\/current$/);
  await openConsent(guest);
  await expect(consent).toBeVisible();
  await expect(consent).not.toBeChecked();
  for (const checked of [true, false]) {
    await consent.click();
    await expect(consent).toBeChecked({ checked });
    expect(real.length).toBe(checked ? 1 : 2);
    const request = real.at(-1)!;
    expect(
      new URL(request.url()).pathname ===
        `/api/v1/rooms/${room_id}/participants/me/consents`,
    ).toBe(true);
    const auth = await request.headerValue("authorization");
    expect(!!room_token && auth === `Bearer ${room_token}`).toBe(true);
    expect(request.postDataJSON().transcript).toBe(checked);
  }
  expect(demo.length).toBe(1);
  await guest.getByRole("dialog").getByRole("button", { name: "닫기" }).click();
  await guest.goBack();
  await expect(guest.locator(".sy-head")).toContainText("스쿼드 1");
  await openPrivacy();
  await expect(consent).toBeChecked();
});

test("같은 게스트가 두 탭에서 서로 다른 방에 동시에 입장하면 한 방만 성공한다", async ({
  browser,
  page,
  request,
}) => {
  test.setTimeout(45000);
  const otherHost = await browser.newPage();
  const context = await browser.newContext();
  try {
    const links = await Promise.all([createRoom(page), createRoom(otherHost)]);
    const tabs = [await context.newPage(), await context.newPage()];
    // 첫 초대 조회에서 발급된 세션을 두 번째 탭도 사용하게 한다.
    for (const [index, tab] of tabs.entries()) {
      await enableRoomDisconnect(tab);
      await tab.goto(links[index]);
      await fillGuest(tab);
    }
    const session = await sessionCookie(tabs[0]);
    expect(Boolean(session)).toBe(true);

    const barrier = Promise.withResolvers<boolean>();
    let waiting = 0;
    await context.route("**/invites/*/join", async (route) => {
      if (++waiting === 2) barrier.resolve(true);
      if (!(await barrier.promise)) return route.abort();
      await route.continue();
    });
    const timer = setTimeout(() => barrier.resolve(false), 5000);
    try {
      const entries = await Promise.all(
        tabs.map(async (tab, index) => {
          // 성공 탭을 알기 전에 첫 응답을 수집하되 거절 탭의 조회는 기다리지 않는다.
          const details: Response[] = [];
          tab.on("response", (response) => {
            if (isDetail(response)) details.push(response);
          });
          const [result] = await Promise.all([
            tab.waitForResponse("**/invites/*/join", { timeout: 10000 }),
            tab
              .getByRole("button", { name: "임시방 입장", exact: true })
              .click(),
          ]);
          const post = result.request();
          expect(post.method()).toBe("POST");
          const cookie = await post.headerValue("cookie");
          expect(cookie?.split(/;\s*/).includes(`SESSION=${session}`)).toBe(
            true,
          );
          const requestId = post.postDataJSON().request_id;
          expect(Boolean(requestId)).toBe(true);
          return { tab, index, requestId, result, details };
        }),
      );
      expect(waiting).toBe(2);
      expect(entries[0].requestId !== entries[1].requestId).toBe(true);
      const [success, rejected] = entries.sort(
        (a, b) => a.result.status() - b.result.status(),
      );
      expect(entries.map(({ result }) => result.status())).toEqual([201, 403]);
      const denied = await rejected.result.json();
      expect(denied.code).toBe("FORBIDDEN");
      expect("room_token" in denied || "livekit_token" in denied).toBe(false);
      await expect(rejected.tab.getByRole("alert")).toContainText(
        "한 번에 한 방",
      );

      const entry = await success.result.json();
      async function checkDetail(detail: Response) {
        expect(detail.status()).toBe(200);
        expect(
          new URL(detail.url()).pathname === `/api/v1/rooms/${entry.room_id}`,
        ).toBe(true);
        await expectRoomTokenOnly(detail.request(), entry.room_token);
        expect((await sessionCookie(success.tab)) === session).toBe(true);
        const { my_participant_id, participants } = await detail.json();
        expect(my_participant_id === entry.participant_id).toBe(true);
        expect(participants.length).toBe(2);
        expect(
          participants.some(
            (p: { participant_id: string }) =>
              p.participant_id === entry.participant_id,
          ),
        ).toBe(true);
      }
      await test.step("성공한 방의 첫 상세 조회", async () => {
        await expect.poll(() => success.details.length).toBeGreaterThan(0);
        await checkDetail(success.details[0]);
      });
      await test.step("재접속 후에도 기존 참여와 거절된 방의 빈자리를 유지한다", async () => {
        await success.tab.evaluate(() =>
          window.dispatchEvent(new Event("drop-room-socket")),
        );
        await expect
          .poll(() => success.details.length, { timeout: 10000 })
          .toBeGreaterThan(1);
        await checkDetail(success.details[1]);
        expect(rejected.details.length).toBe(0);
        const code = new URL(links[rejected.index]).pathname.split("/").at(-1);
        const preview = await request.get("/api/v1/invites/" + code);
        expect(preview.status()).toBe(200);
        const { participants, capacity } = await preview.json();
        expect([participants, capacity]).toEqual([1, 2]);
      });
    } finally {
      clearTimeout(timer);
      barrier.resolve(false);
    }
  } finally {
    await context.close();
    await otherHost.close();
  }
});

for (const method of ["숫자 코드", "링크"]) {
  test(`방 실시간 · ${method} 입장, 홈 왕복과 재접속으로 명단을 복원한다`, async ({
    page: host,
    browser,
  }) => {
    const guest = await browser.newPage();
    let sockets = 0;
    let reads = 0;
    let joined = 0;
    let privateFields = false;
    host.on("request", (request) => {
      if (
        request.method() === "GET" &&
        /^\/api\/v1\/rooms\/[^/]+$/.test(new URL(request.url()).pathname)
      )
        reads++;
    });
    host.on("websocket", (socket) => {
      if (!socket.url().includes("/ws/rooms/")) return;
      sockets++;
      socket.on("framereceived", ({ payload }) => {
        const frame = JSON.parse(payload.toString());
        if (frame.type === "participant.joined") {
          joined++;
          privateFields ||=
            Object.keys(frame.data.participant).sort().join(",") !==
              "nickname,number,participant_id,speak_lang" ||
            frame.data.count !== 2;
        }
      });
    });
    await enableRoomDisconnect(host);
    const link = await createRoom(host);
    if (method === "숫자 코드") {
      const digits = host.locator("[data-room-code]");
      await expect(digits).toHaveText(/^\d{6}$/);
      await guest.goto("/screens/home");
      await guest.locator("[data-code]").fill(await digits.innerText());
      await guest.getByRole("button", { name: "초대 확인" }).click();
    } else await guest.goto(link);
    await host.getByRole("button", { name: "닫기", exact: true }).click();
    await visitDemoHome(host);
    const home = host.getByRole("region", { name: "참여 중인 임시방" });
    await expect(home).toBeVisible();
    await join(guest);
    await expect(home.getByTitle("두번째 사용자", { exact: true })).toHaveCount(
      1,
    );
    await home.getByRole("link", { name: "방으로 돌아가기" }).click();
    await expect(
      host.getByRole("heading", { name: "듀오 연습", exact: true }),
    ).toBeVisible();
    // 기존 5초 폴링 주기를 넘긴 뒤에도 새 조회와 소켓이 없어야 한다.
    await host.waitForTimeout(5200);
    expect({ reads, sockets, joined, privateFields }).toEqual({
      reads: 1,
      sockets: 1,
      joined: 1,
      privateFields: false,
    });
    await host.evaluate(() =>
      window.dispatchEvent(new Event("drop-room-socket")),
    );
    await expect.poll(() => reads).toBe(2);
    await expect(roomCount(host)).toContainText("2 / 2명");
    expect(sockets).toBe(2);
    expect(joined).toBe(1);
    await guest.close();
  });
}

async function enableRoomDisconnect(host: Page) {
  // 방 소켓만 닫아 브라우저의 다른 통신은 유지한다.
  await host.addInitScript(() => {
    window.WebSocket = class extends WebSocket {
      constructor(url: string | URL, protocols?: string | string[]) {
        super(url, protocols);
        if (String(url).includes("/ws/rooms/")) {
          window.addEventListener("drop-room-socket", () => this.close(), {
            once: true,
          });
        }
      }
    };
  });
}

// 테스트 전용 토큰은 Node에서만 읽고, 로컬 API 외부로 보내지 않는다.
const workerToken = process.env.PP17_LOCAL_WORKER_TOKEN;
if (workerToken) {
  test("방 실시간 · 통역 장애 중 재접속해도 영향받는 청자에게만 안내하고 복구한다", async ({
    page: host,
    browser,
    request,
  }) => {
    const guest = await browser.newPage();
    await enableRoomDisconnect(host);
    const created = host.waitForResponse((response) =>
      isEntryPost(response.request()),
    );
    const link = await createRoom(host);
    const { room_id, participant_id } = await (await created).json();
    await host.getByRole("button", { name: "닫기", exact: true }).click();
    let leaked = false;
    guest.on("websocket", (socket) => {
      socket.on("framereceived", ({ payload }) => {
        if (payload.toString().includes("interpretation.status")) leaked = true;
      });
    });
    await guest.goto(link);
    await join(guest);
    async function change(state: "failed" | "recovered") {
      const res = await request.post(
        "http://127.0.0.1:8080/internal/ai-events",
        {
          headers: { Authorization: "Bearer " + workerToken },
          data: {
            events: [
              {
                event_id: crypto.randomUUID(),
                room_id,
                type: "interpretation.status",
                at: new Date().toISOString(),
                data: {
                  participant_ids: [participant_id],
                  state,
                  stage: state === "failed" ? "translation" : null,
                },
              },
            ],
          },
        },
      );
      expect(res.status()).toBe(204);
    }
    await change("failed");
    const banner = host.getByText(/통역이 잠시 멈췄어요/);
    await expect(banner).toBeVisible();
    await expect(guest.getByText(/통역이 잠시 멈췄어요/)).toHaveCount(0);
    const restored = host.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === "/api/v1/rooms/" + room_id,
    );
    await host.evaluate(() =>
      window.dispatchEvent(new Event("drop-room-socket")),
    );
    const snapshot = await (await restored).json();
    expect(snapshot.interpretation_status).toEqual({
      state: "failed",
      stage: "translation",
    });
    await expect(banner).toBeVisible();
    await change("recovered");
    await expect(banner).toHaveCount(0);
    expect(leaked).toBe(false);
    await guest.close();
  });
}

test("방 실시간 · 입장 직후 첫 조회가 실패해도 직접 누르지 않고 복구한다", async ({
  page,
}) => {
  await fillRoom(page);
  await page.route("**/api/v1/rooms/*", failDetailOnce, { times: 1 });
  const failed = waitForDetail(page);
  await page.getByRole("button", { name: "만들기", exact: true }).click();
  expect((await failed).status()).toBe(500);
  const recovered = waitForDetail(page);
  await expect(page.getByRole("alert")).toContainText(
    "방 정보를 불러오지 못했어요",
  );
  await expect(page.getByRole("button", { name: "다시 확인" })).toBeVisible();
  expect((await recovered).status()).toBe(200);
  await expect(
    page.getByRole("heading", { name: "듀오 연습", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("방 실시간 · 재인증 뒤 조회가 한 번 실패해도 명단을 유지하고 놓친 입장을 자동으로 복원한다", async ({
  page: host,
  browser,
}) => {
  await enableRoomDisconnect(host);
  const link = await createRoom(host);
  await host.getByRole("button", { name: "닫기", exact: true }).click();
  const guest = await browser.newPage();
  await guest.goto(link);
  const reconnect = Promise.withResolvers<void>();
  await host.routeWebSocket("**/ws/rooms/*", async (route) => {
    await reconnect.promise;
    route.connectToServer();
  });
  await host.evaluate(() =>
    window.dispatchEvent(new Event("drop-room-socket")),
  );
  await expect(
    host.getByRole("button", { name: "직접 다시 연결" }),
  ).toBeVisible();
  await join(guest);
  const participant = host.getByText("두번째 사용자", { exact: true });
  await expect(participant).toHaveCount(0);
  await host.route("**/api/v1/rooms/*", failDetailOnce, { times: 1 });
  const failed = waitForDetail(host);
  reconnect.resolve();
  expect((await failed).status()).toBe(500);
  const next = waitForDetail(host);
  await expect(host.getByRole("alert")).toContainText("최신 방 정보");
  await expect(host.locator(".cr-members li")).toHaveCount(1);
  await expect(host.locator(".cr-members")).toContainText("방장");
  const restored = await (await next).json();
  expect(restored.participants.length).toBe(2);
  await expect(roomCount(host)).toContainText("2 / 2명");
  await expect(participant).toHaveCount(0);
  await visitDemoHome(host);
  await expect(host.getByTitle("두번째 사용자", { exact: true })).toHaveCount(
    1,
  );
  await expect(host.getByRole("alert")).toHaveCount(0);
  await guest.close();
});

async function joinByNumericCode(host: Page, guest: Page) {
  const { url: link, fixedUrl } = await createRoomInvites(host, "3");
  const digits = host.locator("[data-room-code]");
  await expect(digits).toHaveText(/^\d{6}$/);
  await guest.goto("/screens/code");
  await guest.getByLabel("초대 코드").fill(await digits.innerText());
  await guest.getByRole("button", { name: "초대 확인", exact: true }).click();
  await guest.getByLabel("닉네임").fill("손님");
  const [joined] = await Promise.all([
    guest.waitForResponse("**/invites/*/join"),
    guest.getByRole("button", { name: /필수 항목 모두/ }).click(),
  ]);
  expect(joined.status()).toBe(201);
  const { room_id, room_token } = await joined.json();
  await expect(guest).toHaveURL(/rooms\/current$/);
  await expect(
    guest.getByRole("heading", { name: "듀오 연습", exact: true }),
  ).toBeVisible();
  return { link, fixedUrl, room_id, room_token };
}

test("통화 중 방 권한이 만료되면 새 참여자가 통화에 들어와도 방을 다시 조회하지 않는다", async ({
  page: host,
  browser,
}) => {
  await enableRoomDisconnect(host);
  const link = await createRoom(host);
  await host.getByRole("button", { name: "닫기", exact: true }).click();
  await expect(host.getByText("음성 연결됨", { exact: true })).toBeVisible();
  const guest = await browser.newPage();
  await guest.goto(link);
  let reads = 0;
  await host.route("**/api/v1/rooms/*", (route) => {
    reads++;
    return route.continue({
      headers: { ...route.request().headers(), authorization: undefined },
    });
  });
  const denied = waitForDetail(host);
  await host.evaluate(() =>
    window.dispatchEvent(new Event("drop-room-socket")),
  );
  expect((await denied).status()).toBe(401);
  const reenter = host.getByRole("button", { name: "초대 코드 입력" });
  await expect(reenter).toBeVisible();
  await join(guest);
  await guest.getByRole("button", { name: "통화 연결", exact: true }).click();
  await expect(guest.getByText("음성 연결됨", { exact: true })).toBeVisible();
  // 통화 참여자 보충 조회 주기를 넘겨도 처음 거절된 요청만 남아야 한다.
  await host.waitForTimeout(5200);
  expect(reads).toBe(1);
  await expect(reenter).toBeVisible();
  await expect(host.locator(".cr-members li")).toHaveCount(0);
  await guest.close();
});

test("숫자 초대 통화 재접속 중 404를 받으면 종료 안내와 초대 코드 입력란을 표시한다", async ({
  page: host,
  browser,
}) => {
  const guest = await browser.newPage();
  await enableRoomDisconnect(guest);
  const { room_id } = await joinByNumericCode(host, guest);
  const members = guest.locator(".cr-members li");
  await expect(members).toHaveCount(2);
  await guest.getByRole("button", { name: "통화 연결", exact: true }).click();
  await expect(guest.getByText("음성 연결됨", { exact: true })).toBeVisible();
  await guest.route("**/api/v1/rooms/" + room_id, (route) =>
    route.fulfill({ status: 404, json: { code: "NOT_FOUND" } }),
  );
  const denied = waitForDetail(guest);
  await guest.evaluate(() =>
    window.dispatchEvent(new Event("drop-room-socket")),
  );
  expect((await denied).status()).toBe(404);
  await expect(guest).toHaveURL(/\/screens\/code$/);
  await expect(guest.getByRole("alert")).toContainText("새 초대 코드");
  await expect(guest.getByLabel("초대 코드")).toBeEditable();
  await expect(members).toHaveCount(0);
  await expect(
    guest.getByRole("complementary", { name: "음성 통화" }),
  ).toHaveCount(0);
  await guest.close();
});

test("숫자 코드 입장 후 내 목소리에서 방 토큰으로 상태를 조회하고 복제 켜기를 표시한다", async ({
  page: host,
  browser,
}) => {
  const guest = await browser.newPage();
  // 실제 입장 절차를 거치고, 녹음을 마친 탭의 샘플 준비 상태만 재현한다.
  await guest.addInitScript((id) => {
    sessionStorage.setItem(
      "pingpong.voiceUpload",
      JSON.stringify({ id, ready: true, expiresAt: Date.now() + 600000 }),
    );
  }, "vs_ready");
  const { link, room_id, room_token } = await joinByNumericCode(host, guest);
  const members = guest.locator(".cr-members");
  const sidebar = guest.locator(".cr-list");
  await expect(members.locator("li")).toHaveCount(2);
  await expect(members).toContainText("방장");
  await expect(sidebar.locator("li")).toHaveCount(2);
  const next = await browser.newPage();
  await next.goto(link);
  await join(next);
  await expect(members.locator("li")).toHaveCount(3);
  await expect(members.getByText("두번째 사용자", { exact: true })).toHaveCount(
    1,
  );
  await expect(sidebar.locator("li")).toHaveCount(3);
  await expect(sidebar.getByText("두번째 사용자", { exact: true })).toHaveCount(
    1,
  );
  await next.close();
  const path = "/api/v1/rooms/" + room_id + "/participants/me/voice-sample";

  const [read] = await Promise.all([
    guest.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === path &&
        response.request().method() === "GET",
    ),
    guest.getByRole("button", { name: "내 목소리", exact: true }).click(),
  ]);
  expect(read.status()).toBe(200);
  await expectRoomTokenOnly(read.request(), room_token);
  const toggle = guest.getByRole("switch", { name: /복제 켜기/ });
  await expect(toggle).toBeVisible();
  await expect(toggle).toBeEnabled();
  await expect(toggle).not.toBeChecked();
  await guest.close();
});

async function leaveParty(page: Page) {
  await page.getByRole("button", { name: "방 나가기", exact: true }).click();
  const [response] = await Promise.all([
    page.waitForResponse("**/participants/me"),
    page.getByRole("button", { name: "나가기", exact: true }).click(),
  ]);
  expect(response.request().method()).toBe("DELETE");
  expect(response.status()).toBe(204);
  await expect(page).toHaveURL(/\/screens\/login$/);
}

test("임시방 퇴장 · 방장이 나가면 초대 권한이 넘어가고 마지막 퇴장 후 두 초대가 만료된다", async ({
  page: host,
  browser,
  request,
}) => {
  const guest = await browser.newPage();
  const { link, fixedUrl, room_id, room_token } = await joinByNumericCode(
    host,
    guest,
  );
  const code = await host.locator("[data-room-code]").innerText();
  await host.getByRole("button", { name: "닫기", exact: true }).click();
  await expect(roomCount(host)).toContainText("2 / 3명");
  await expect(guest.locator(".cr-members li")).toHaveCount(2);
  const invite = guest.getByRole("button", { name: "참여자 초대" });
  await expect(invite).toHaveCount(0);
  await leaveParty(host);
  await expect(guest.locator(".cr-members li")).toHaveCount(1);
  await invite.click();
  await expect(guest.getByLabel("초대 링크", { exact: true })).toHaveValue(
    link,
  );
  await expect(guest.locator("[data-room-code]")).toHaveText(code);
  await guest.getByRole("button", { name: "닫기", exact: true }).click();
  await leaveParty(guest);
  const denied = await request.delete(
    "/api/v1/rooms/" + room_id + "/participants/me",
    {
      headers: { Authorization: "Bearer " + room_token },
    },
  );
  expect(denied.status()).toBe(401);
  for (const id of [code, new URL(fixedUrl).pathname.split("/").pop()]) {
    expect((await request.get("/api/v1/invites/" + id)).status()).toBe(410);
  }
  await guest.close();
});

async function fullParty(host: Page, guest: Page) {
  const link = await createRoom(host);
  await host.getByRole("button", { name: "닫기", exact: true }).click();
  await guest.goto(link);
  const joined = guest.waitForResponse("**/invites/*/join");
  await join(guest);
  await expect(roomCount(host)).toContainText("2 / 2명");
  const { room_id, participant_id, room_token } = await (await joined).json();
  return { link, room_id, participant_id, room_token };
}

test("임시방 복귀 · 새로고침 후 같은 참여자로 돌아와 이전 동의를 확인하고 변경한다", async ({
  page: host,
  browser,
}) => {
  const guest = await browser.newPage();
  const original = await fullParty(host, guest);
  const transcript = guest.getByRole("switch", {
    name: "현재 방 대화 기록 동의",
  });
  await openConsent(guest);
  const saved = guest.waitForResponse("**/participants/me/consents");
  await transcript.click();
  expect((await saved).status()).toBe(200);
  await expect(transcript).toBeChecked();

  let joins = 0;
  let writes = 0;
  guest.on("request", (r) => {
    if (isEntryPost(r)) joins++;
    if (r.method() === "PUT" && r.url().endsWith("/consents")) writes++;
  });
  const resumed = guest.waitForResponse("**/room-sessions/resume");
  await guest.reload();
  const accept = guest.getByRole("button", {
    name: "여기서 이어가기",
    exact: true,
  });
  const title = guest.getByRole("heading", { name: "듀오 연습", exact: true });
  await expect(accept.or(title).first()).toBeVisible({ timeout: 12000 });
  if (await accept.isVisible()) await accept.click();
  const response = await resumed;
  expect(response.status()).toBe(200);
  const data = await response.json();
  expect(data.participant_id).toBe(original.participant_id);
  expect(data.room_id).toBe(original.room_id);
  expect(!!data.room_token && data.room_token !== original.room_token).toBe(
    true,
  );
  expect(data.resume_target).toBe("room");
  await expect(guest.locator(".cr-members li")).toHaveCount(2);
  await expect(roomCount(host)).toContainText("2 / 2명");
  expect(joins).toBe(0);
  expect(writes).toBe(0);
  await openConsent(guest);
  await expect(transcript).toBeChecked();
  const changed = guest.waitForResponse("**/participants/me/consents");
  await transcript.click();
  const updated = await changed;
  expect(updated.status()).toBe(200);
  await expectRoomTokenOnly(updated.request(), data.room_token);
  await expect(transcript).not.toBeChecked();
  await guest.getByRole("dialog").getByRole("button", { name: "닫기" }).click();
  await leaveParty(guest);
  await leaveParty(host);
  await guest.close();
});

test("임시방 복귀 · 만석인 초대 링크에서 통화 이동을 취소하면 원래 탭을 유지하고 승인한 뒤에만 교체한다", async ({
  page: host,
  browser,
}) => {
  const context = await browser.newContext();
  const guest = await context.newPage();
  const original = await fullParty(host, guest);
  const connect = guest.waitForResponse("**/participants/me/call");
  await guest.getByRole("button", { name: "통화 연결", exact: true }).click();
  expect((await connect).status()).toBe(200);
  const connected = (p: Page) => p.getByText("음성 연결됨", { exact: true });
  await expect(connected(guest)).toBeVisible();
  const next = await context.newPage();
  let posts = 0;
  next.on("request", (r) => {
    if (r.url().endsWith("/room-sessions/resume")) posts++;
  });
  await next.goto(original.link);
  const back = next.getByRole("button", { name: "기존 방으로 돌아가기" });
  await expect(back).toBeVisible();
  expect(posts).toBe(0);
  await expect(connected(guest)).toBeVisible();
  const accept = next.getByRole("button", {
    name: "여기서 이어가기",
    exact: true,
  });
  await back.click();
  await expect(accept).toBeVisible();
  await next.getByRole("button", { name: "취소", exact: true }).click();
  await expect(connected(guest)).toBeVisible();
  expect(posts).toBe(0);
  await back.click();
  const result = next.waitForResponse("**/room-sessions/resume");
  await accept.click();
  const response = await result;
  expect(response.status()).toBe(200);
  const data = await response.json();
  expect(data.participant_id).toBe(original.participant_id);
  expect(data.resume_target).toBe("call");
  await expect(connected(next)).toBeVisible({ timeout: 12000 });
  await expect(connected(guest)).toHaveCount(0);
  await expect(next.locator(".cr-members li")).toHaveCount(2);
  expect(posts).toBe(1);
  const denied = await guest.request.get("/api/v1/rooms/" + original.room_id, {
    headers: { Authorization: "Bearer " + original.room_token },
  });
  expect(denied.status()).toBe(401);
  const waiting = next.waitForResponse("**/participants/me/call");
  await next.getByRole("button", { name: "통화만 종료", exact: true }).click();
  expect((await waiting).status()).toBe(200);
  await expect(roomCount(host)).toContainText("2 / 2명");
  await leaveParty(next);
  await leaveParty(host);
  await context.close();
});

for (const mode of ["통화", "대기"] as const) {
  test(`임시방 복귀 · ${mode} 탭이 닫히면 유예 안에는 같은 자리로 복귀하고 만료 후에만 자리를 비운다`, async ({
    page: host,
    browser,
  }) => {
    const inCall = mode === "통화";
    test.setTimeout(inCall ? 160000 : 235000);
    const context = await browser.newContext();
    let callRequests = 0;
    context.on("request", (request) => {
      if (
        request.url().endsWith("/participants/me/call") ||
        request.url().endsWith("/livekit-token")
      )
        callRequests++;
    });
    const guest = await context.newPage();
    const original = await fullParty(host, guest);
    if (inCall) {
      const connect = guest.waitForResponse("**/participants/me/call");
      await guest
        .getByRole("button", { name: "통화 연결", exact: true })
        .click();
      expect((await connect).status()).toBe(200);
    }
    const members = roomCount(host);
    const current = async () => {
      const response = await context.request.get(
        "/api/v1/room-sessions/current",
      );
      expect(response.status()).toBe(200);
      return response.json();
    };
    async function waitForGrace() {
      await expect
        .poll(async () => (await current()).reconnect_deadline_at, {
          timeout: inCall ? 30000 : 75000,
          intervals: [1000],
        })
        .toBeTruthy();
      const state = await current();
      expect(state.participant_id).toBe(original.participant_id);
      expect(state.state).toBe(inCall ? "reconnecting" : "ready");
      await expect(members).toContainText("2 / 2명");
      return Date.parse(state.reconnect_deadline_at);
    }
    if (!inCall) {
      // 첫 Pong을 받아야 닫힌 탭의 마지막 응답부터 부재 시간을 잴 수 있다.
      await expect
        .poll(async () => (await current()).state, { timeout: 20000 })
        .toBe("confirm_transfer");
    }
    await guest.close();
    await waitForGrace();
    const restored = await context.newPage();
    const resumed = restored.waitForResponse("**/room-sessions/resume");
    const reconnected = inCall
      ? restored.waitForResponse("**/participants/me/call")
      : null;
    await restored.goto("/rooms/current");
    const same = await (await resumed).json();
    expect(same.participant_id).toBe(original.participant_id);
    expect(same.room_id).toBe(original.room_id);
    expect(same.resume_target).toBe(inCall ? "call" : "room");
    if (reconnected) {
      expect((await reconnected).status()).toBe(200);
      await expect(
        restored.getByText("음성 연결됨", { exact: true }),
      ).toBeVisible();
    } else {
      await expect(
        restored.getByRole("button", { name: "통화 연결", exact: true }),
      ).toBeVisible();
      expect(callRequests).toBe(0);
    }
    await expect
      .poll(async () => (await current()).reconnect_deadline_at, {
        timeout: 20000,
      })
      .toBeNull();
    await expect(members).toContainText("2 / 2명");
    await restored.close();
    const deadline = await waitForGrace();
    expect(deadline - Date.now()).toBeGreaterThan(50000);
    await expect(members).toContainText("1 / 2명", { timeout: 80000 });
    expect(Date.now()).toBeGreaterThanOrEqual(deadline);
    expect((await current()).state).toBe("none");
    if (!inCall) expect(callRequests).toBe(0);
    await leaveParty(host);
    await context.close();
  });
}

test("임시방 복귀 · 세션이 없으면 참여를 새로 만들지 않는다", async ({
  page,
}) => {
  let posts = 0;
  page.on("request", (request) => {
    if (request.method() === "POST") posts++;
  });
  const state = page.waitForResponse("**/room-sessions/current");
  await page.goto("/rooms/current");
  expect(await (await state).json()).toEqual({ state: "no_session" });
  await expect(
    page.getByText(/이 브라우저의 입장 정보를 확인할 수 없어요/),
  ).toBeVisible();
  expect(posts).toBe(0);
});

test("임시방 복귀 · 통화 상태가 먼저 바뀌면 이동 확인을 다시 받는다", async ({
  page: host,
  browser,
}) => {
  const context = await browser.newContext();
  const guest = await context.newPage();
  const original = await fullParty(host, guest);
  // 연결 보고가 먼저 도착한 뒤 같은 버전의 요청이 뒤늦게 도착한 상황을 만든다.
  const statuses: number[] = [];
  await guest.route("**/participants/me/call", async (route) => {
    const response = await route.fetch();
    statuses.push(response.status());
    if (statuses.length === 1) await route.continue();
    else await route.fulfill({ response });
  });
  const conflict = guest.waitForResponse(
    (response) =>
      response.url().endsWith("/participants/me/call") &&
      response.status() === 409,
  );
  await guest.getByRole("button", { name: "통화 연결", exact: true }).click();
  expect((await (await conflict).json()).code).toBe("ROOM_SESSION_CHANGED");
  await expect.poll(() => statuses).toEqual([200, 200]);

  const next = await context.newPage();
  const current = next.waitForResponse("**/room-sessions/current");
  await next.goto(original.link);
  expect((await (await current).json()).participant_id).toBe(
    original.participant_id,
  );
  const checked = next.waitForResponse("**/room-sessions/current");
  await next.getByRole("button", { name: "기존 방으로 돌아가기" }).click();
  expect((await (await checked).json()).state).toBe("confirm_transfer");
  const accept = next.getByRole("button", {
    name: "여기서 이어가기",
    exact: true,
  });
  await expect(accept).toBeVisible();
  const waiting = guest.waitForResponse("**/participants/me/call");
  await guest.getByRole("button", { name: "통화만 종료", exact: true }).click();
  expect((await waiting).status()).toBe(200);
  const stale = next.waitForResponse("**/room-sessions/resume");
  await accept.click();
  expect((await stale).status()).toBe(409);
  await expect(next.getByText(/참여 상태가 바뀌었거나/)).toBeVisible();
  await expect(
    guest.getByRole("button", { name: "통화 연결", exact: true }),
  ).toBeVisible();
  await leaveParty(guest);
  await leaveParty(host);
  await context.close();
});

test("임시방 복귀 · 새 통화 상태 저장이 503이어도 통화만 나가면 유예 뒤에도 방에 남는다", async ({
  page: host,
  context,
}) => {
  test.setTimeout(110000);
  const callPath = "**/participants/me/call";
  const connected = host.waitForResponse(callPath);
  await createRoom(host);
  await host.getByRole("button", { name: "닫기", exact: true }).click();
  const first = await connected;
  expect(first.status()).toBe(200);
  const previousSid = first.request().postDataJSON().participant_sid;
  const next = await context.newPage();
  // 새 SID가 서버에 기록되기 전 장애를 한 번만 모의한다. 대기 전환과 유예 판정은 실제 서버에서 처리한다.
  await next.route(
    callPath,
    (route) =>
      route.fulfill({
        status: 503,
        json: {
          code: "ROOM_SESSION_UNAVAILABLE",
          message: "일시적인 연결 확인 실패",
        },
      }),
    { times: 1 },
  );
  const resumed = next.waitForResponse("**/room-sessions/resume");
  const rejected = next.waitForResponse(callPath);
  await next.goto("/rooms/current");
  await next
    .getByRole("button", { name: "여기서 이어가기", exact: true })
    .click();
  const session = await (await resumed).json();
  expect(session.resume_target).toBe("call");
  const failed = await rejected;
  expect(failed.status()).toBe(503);
  const attempt = failed.request().postDataJSON();
  expect(attempt.target).toBe("call");
  expect(attempt.participant_sid !== previousSid).toBe(true);
  await expect(
    next.getByRole("button", { name: "상태 다시 보내기" }).first(),
  ).toBeVisible();
  const waiting = next.waitForResponse(
    (r) =>
      r.url().endsWith("/participants/me/call") &&
      r.status() === 200 &&
      r.request().postDataJSON().target === "room",
    { timeout: 15000 },
  );
  await next.getByRole("button", { name: "통화만 종료", exact: true }).click();
  expect((await (await waiting).json()).target).toBe("room");
  const start = Date.now();
  await expect
    .poll(
      async () => {
        const current = await context.request.get(
          "/api/v1/room-sessions/current",
        );
        const state = await current.json();
        expect(state.participant_id).toBe(session.participant_id);
        expect(state.reconnect_deadline_at).toBeNull();
        return Date.now() - start;
      },
      { timeout: 80000, intervals: [5000] },
    )
    .toBeGreaterThanOrEqual(65000);
  await expect(
    next.getByRole("button", { name: "통화 연결", exact: true }),
  ).toBeVisible();
  await leaveParty(next);
});
