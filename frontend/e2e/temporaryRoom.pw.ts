import { expect, test, type Page } from "@playwright/test";
import currentRoom from "../../contracts/room/current.response.json" with { type: "json" };

async function mockNoRoom(page: Page) {
  await page.route("**/api/v1/voice-profile", (route) =>
    route.fulfill({
      json: { user_id: null, voice_sample_id: null, auto_voice: false },
    }),
  );
  await page.route("**/api/v1/room-sessions/current", (route) => {
    expect(route.request().method()).toBe("GET");
    return route.fulfill({ json: { state: "none" } });
  });
}

const preview = {
  name: "연습 파티",
  game: "pubg",
  map: null,
  langs: ["ko"],
  participants: 1,
  capacity: 2,
};

test("초대 코드에서 한글을 걸러 내고 앞자리 0을 포함한 여섯 자리로 조회한다", async ({
  page,
}) => {
  await page.route("**/api/v1/invites/012345", (route) =>
    route.fulfill({ json: preview }),
  );
  await page.goto("/screens/home");
  const input = page.getByLabel("초대 코드");
  await input.fill("한글abc");
  await expect(input).toHaveValue("");
  await input.fill("한0글12-3 45");
  await input.press("6");
  await expect(input).toHaveValue("012-345");
  await input.press("Enter");
  await expect(page.locator(".room-banner")).toContainText(preview.name);
});

test("초대 확인 중 파티 만들기를 열고 취소하면 이전 조회를 중단하고 홈에 남는다", async ({
  page,
}) => {
  const url = "**/api/v1/invites/012345";
  const gate = Promise.withResolvers<void>();
  await page.route(url, async (route) => {
    await gate.promise;
    await route.fulfill({ json: preview });
  });
  await page.goto("/screens/home");
  await page.getByLabel("초대 코드").fill("012345");
  const started = page.waitForRequest(url);
  await page.getByRole("button", { name: "초대 확인" }).click();
  const request = await started;
  const aborted = page.waitForEvent("requestfailed", (r) => r === request);
  await page.getByRole("button", { name: "파티", exact: true }).click();
  await page.getByRole("link", { name: "파티 만들기" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "취소" }).click();
  // 주소가 먼저 바뀌므로 생성 창 뒤에 있던 홈이 사라질 때까지 기다린다.
  await expect(page.locator("dialog")).toHaveCount(0);
  const input = page.getByLabel("초대 코드");
  await expect(input).toHaveValue("012-345");
  gate.resolve();
  await aborted;
  await expect(page).toHaveURL(/screens\/home$/);
  await expect(page.getByRole("alert")).toHaveCount(0);
  await input.click();
  await expect(input).toBeFocused();
  const retried = page.waitForRequest(url);
  await input.press("Enter");
  await retried;
  await expect(page.locator(".room-banner")).toContainText(preview.name);
});

for (const [status, code, message] of [
  [429, "TOO_MANY_REQUESTS", /요청이 너무 많아요.*잠시 후/],
  [503, "SERVICE_UNAVAILABLE", /잠시 후 다시 시도/],
  [410, "INVITE_EXPIRED", /만료.*방장에게 새 초대 링크/],
] as const) {
  test(`초대 링크 조회가 ${status}이면 입장을 막고 직접 확인한 초대만 표시한다`, async ({
    page,
  }) => {
    let retry = false;
    const requests: string[] = [];
    const path = "/api/v1/invites/test-link";
    await page.route("**/api/v1/**", (route) => {
      const request = route.request();
      requests.push(`${request.method()} ${new URL(request.url()).pathname}`);
      if (request.method() !== "GET") return route.abort();
      // 최초 화면이 다시 마운트돼도 직접 재확인하기 전까지는 같은 오류를 유지한다.
      if (!retry) return route.fulfill({ status, json: { code } });
      return route.fulfill({ json: preview });
    });
    await mockNoRoom(page);
    await page.goto("/i/test-link");
    await expect(page.getByRole("alert")).toContainText(message);
    await expect(page.getByLabel("닉네임")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "임시방 입장" })).toHaveCount(
      0,
    );
    expect(new Set(requests)).toEqual(new Set([`GET ${path}`]));
    const initial = requests.length;

    if (status === 410) {
      await page.getByRole("link", { name: "다른 초대 코드 입력" }).click();
      await page.getByLabel("초대 코드").fill("012345");
      retry = true;
      await page.getByRole("button", { name: "초대 확인" }).click();
    } else {
      retry = true;
      await page.getByRole("button", { name: "다시 확인" }).click();
    }
    await expect(page.locator(".room-banner")).toContainText(preview.name);
    await expect(page.getByLabel("닉네임")).toBeVisible();
    await expect(page.getByRole("alert")).toHaveCount(0);
    expect(requests.slice(initial)).toEqual([
      status === 410 ? "GET /api/v1/invites/012345" : `GET ${path}`,
    ]);
  });
}

test("임시방 이름과 닉네임은 앞뒤 공백을 뺀 뒤 제한을 적용하고 원문을 자르지 않는다", async ({
  page,
}) => {
  await page.goto("/rooms/new");
  await page.getByRole("checkbox", { name: "임시방으로 만들기" }).check();
  const room = page.getByLabel("방 이름");
  const name = "가".repeat(25) + "끝";
  const next = page.getByRole("button", { name: "다음", exact: true });
  await room.fill(name + "초");
  await next.click();
  await expect(room).toHaveValue(name + "초");
  await expect(room).toHaveAccessibleDescription(
    "앞뒤 공백을 제외하고 26자 이내로 입력해 주세요.",
  );
  await room.fill(" " + name + " ");
  await next.click();
  const nickname = page.getByLabel("닉네임");
  const nick = "나".repeat(19) + "끝";
  await nickname.fill(nick + "초");
  await page.locator('[name="terms_accepted"]').check();
  await page.locator('[name="ai_processing"]').check();
  const request = page.waitForRequest(
    (r) => r.method() === "POST" && r.url().endsWith("/api/v1/rooms"),
  );
  await page.route("**/api/v1/**", (route) =>
    route.request().url().endsWith("/guest-sessions")
      ? route.fulfill({ status: 204 })
      : route.fulfill({ status: 501, json: { code: "NOT_IMPLEMENTED" } }),
  );
  const create = page.getByRole("button", { name: "만들기", exact: true });
  await create.click();
  await expect(nickname).toHaveValue(nick + "초");
  await expect(nickname).toHaveAccessibleDescription(
    "앞뒤 공백을 제외하고 20자 이내로 입력해 주세요.",
  );
  await nickname.fill(" " + nick + " ");
  await create.click();
  expect((await request).postDataJSON()).toMatchObject({
    name,
    nickname: nick,
  });
});

test("다음을 두 번 누르거나 Enter를 누르고 있어도 동의가 바뀌거나 방이 만들어지지 않는다", async ({
  page,
}) => {
  let posts = 0;
  page.on("request", (request) => {
    if (request.method() === "POST") posts++;
  });
  await mockNoRoom(page);
  await page.goto("/screens/login");
  await page.getByRole("link", { name: "게스트로 방 만들기" }).click();
  const room = page.getByLabel("방 이름");
  const next = page.getByRole("button", { name: "다음", exact: true });
  const create = page.getByRole("button", { name: "만들기", exact: true });
  const checked = page.locator(".room-consents input:checked");
  const back = page.getByRole("button", { name: "이전", exact: true });
  await room.fill(preview.name);
  // "다음"의 왼쪽은 새 단계의 동의 항목, 오른쪽은 동의 설명 버튼과 겹친다.
  for (const x of [10, 85]) {
    await next.dblclick({ position: { x, y: 10 } });
    await expect(create).toBeVisible();
    await expect(checked).toHaveCount(0);
    await expect(page.getByRole("dialog")).toHaveCount(1);
    await back.click();
  }
  await next.click();
  await page.getByLabel("닉네임").fill("방장");
  await page.locator('[name="terms_accepted"]').check();
  await page.locator('[name="ai_processing"]').check();
  await back.click();
  await room.focus();
  await page.keyboard.down("Enter");
  await page.keyboard.down("Enter");
  await page.keyboard.down("Enter");
  await page.keyboard.up("Enter");
  await expect(create).toBeEnabled();
  await expect(checked).toHaveCount(2);
  await expect(page.locator('[name="transcript"]')).not.toBeChecked();
  expect(posts).toBe(0);
});

test("휴대폰에서 어떤 언어를 골라도 아래 항목이 움직이지 않는다", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 760 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.route("**/api/v1/invites/test-link", (route) =>
    route.fulfill({ json: preview }),
  );
  await mockNoRoom(page);
  await page.goto("/i/test-link");
  const consents = page.locator(".room-consents");
  const top = async () => (await consents.boundingBox())!.y;
  await page.getByRole("button", { name: /^듣기 언어/ }).click();
  const before = await top();
  for (const group of ["내 언어", "듣기 언어"])
    for (const name of ["日本語", "中文", "English", "한국어"]) {
      await page
        .getByRole("radiogroup", { name: group })
        .getByRole("radio", { name })
        .check();
      expect(await top()).toBe(before);
    }
});

test("숫자 코드 입장에서도 닉네임을 자르지 않고 공백 제거 후 20자까지 보낸다", async ({
  page,
}) => {
  await page.route("**/api/v1/invites/004211", (route) =>
    route.fulfill({ json: preview }),
  );
  await page.route("**/api/v1/invites/004211/join", (route) =>
    route.fulfill({ status: 501, json: { code: "NOT_IMPLEMENTED" } }),
  );
  await page.goto("/screens/code");
  await page.locator("[data-code]").fill("004211");
  await page.locator('[data-go="code-ok"]').click();
  const nickname = page.getByLabel("닉네임");
  const nick = "손".repeat(19) + "끝";
  const submit = page.getByRole("button", { name: /필수 항목 모두/ });
  await nickname.fill(nick + "초");
  await submit.click();
  await expect(page.getByRole("alert")).toContainText("20자 이내");
  await expect(nickname).toHaveValue(nick + "초");
  await nickname.fill(" " + nick + " ");
  const join = page.waitForRequest("**/invites/004211/join");
  await submit.click();
  expect((await join).postDataJSON().nickname).toBe(nick);
});

for (const [width, height] of [
  [320, 568],
  [390, 844],
  [1024, 768],
]) {
  test(`이미 방에 있는 사람의 입장이 거절되면 이유가 화면 안에 보인다 (${width}×${height})`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.route("**/api/v1/invites/test-link", (route) =>
      route.fulfill({ json: preview }),
    );
    await page.route("**/api/v1/room-sessions/current", (route) =>
      route.fulfill({ json: currentRoom }),
    );
    let reject = () => {};
    const held = new Promise<void>((resolve) => (reject = resolve));
    await page.route("**/api/v1/invites/test-link/join", async (route) => {
      await held;
      await route.fulfill({ status: 403, json: { code: "FORBIDDEN" } });
    });
    await page.goto("/i/test-link");
    const back = page.getByRole("button", { name: "기존 방으로 돌아가기" });
    await expect(back).toBeVisible();
    await page.getByLabel("닉네임").fill("손님");
    for (const box of await page.getByRole("checkbox", { name: /필수/ }).all())
      await box.check();
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
    const scrolled = await page.evaluate(() => scrollY);
    await page.locator('.room-actions button[type="submit"]').click();

    // 처리하는 동안 위쪽 칸이 사라지면 화면이 밀려 올라간다.
    await expect(page.getByRole("button", { name: "처리 중…" })).toBeVisible();
    await expect(back).toBeVisible();
    expect(await page.evaluate(() => scrollY)).toBe(scrolled);

    reject();
    const alert = page.getByRole("alert");
    await expect(alert).toContainText("한 번에 한 방에만 참여할 수 있어요");
    await expect(back).toBeEnabled();
    await expect(alert).toBeInViewport({ ratio: 1 });
  });
}

for (const action of ["만들기", "임시방 입장"]) {
  test(`${action}에서 동의 안내를 읽고 닫아도 선택과 입력을 유지하며 제출하지 않는다`, async ({
    page,
  }) => {
    const create = action === "만들기";
    if (!create) await page.setViewportSize({ width: 320, height: 720 });
    let posts = 0;
    await page.route("**/api/v1/**", (route) => {
      if (route.request().method() === "GET")
        return route.fulfill({ json: preview });
      posts++;
      return route.abort();
    });
    await mockNoRoom(page);
    await page.goto(create ? "/rooms/new" : "/i/test-link");
    if (create) {
      await page.getByRole("checkbox", { name: "임시방으로 만들기" }).check();
      await page.getByLabel("방 이름").fill(preview.name);
      await page.getByRole("button", { name: "다음", exact: true }).click();
    }
    const nickname = page.getByLabel("닉네임");
    const language = (group: string, name: string) =>
      page
        .getByRole("radiogroup", { name: group })
        .getByRole("radio", { name });
    const speak = language("내 언어", "日本語");
    const listen = language("듣기 언어", "English");
    const toggle = page.getByRole("button", { name: /^듣기 언어/ });
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await speak.check();
    await expect(toggle).toContainText("日本語");
    await toggle.click();
    await expect(language("듣기 언어", "日本語")).toBeChecked();
    await nickname.fill("손님");
    await listen.check();
    const group = page.getByRole("group", { name: "통역 및 기록 동의" });
    const all = page.getByRole("checkbox", {
      name: "전체 동의",
      exact: true,
    });
    const checked = group.locator("input:checked");
    await expect(page.getByRole("radio", { name: /목소리/ })).toHaveCount(0);
    await expect(group.getByRole("checkbox", { name: /필수/ })).toHaveCount(2);
    await expect(
      group.getByRole("checkbox", { name: /선택.*기록/ }),
    ).toHaveCount(1);
    await expect(checked).toHaveCount(0);
    const voice = group.getByRole("checkbox", { name: /내 목소리로 통역하기/ });
    await all.check();
    await expect(voice).toBeChecked();
    await expect(checked).toHaveCount(4);
    await voice.uncheck();
    await expect(all).toHaveJSProperty("indeterminate", true);
    await expect(checked).toHaveCount(3);
    await voice.check();
    await expect(all).toBeChecked();
    await all.uncheck();
    await expect(checked).toHaveCount(0);
    const submit = page.getByRole("button", { name: action, exact: true });
    const wrong = group.locator('[aria-invalid="true"]');
    await submit.click();
    await expect(wrong).toHaveCount(2);
    await expect(wrong.first()).toBeFocused();
    await expect(group).toContainText("필수 항목에 동의해 주세요.");
    await group.getByRole("checkbox", { name: /필수.*이용약관/ }).check();
    await group.getByRole("checkbox", { name: /필수.*AI 통역/ }).check();
    await expect(wrong).toHaveCount(0);
    await expect(all).toHaveJSProperty("indeterminate", true);

    for (const [title, text, close] of [
      ["게스트 이용약관", "실제 통화방", "닫기"],
      ["음성 사용 및 실시간 AI 통역 처리", "AI 모델 서버", "Escape"],
      ["음성 사용 및 실시간 AI 통역 처리", "AI 모델 서버", "cancel"],
      ["내 목소리로 통역하기", "내 말소리 3초", "확인"],
      ["대화 기록 저장", "모두가 동의", "확인"],
    ]) {
      const show = group.getByRole("button", { name: title + " 보기" });
      await expect(show).toHaveAttribute("aria-haspopup", "dialog");
      await show.press("Enter");
      const dialog = page.getByRole("dialog", { name: title, exact: true });
      await expect(dialog).toContainText(text);
      if (close === "Escape") await page.keyboard.press("Escape");
      // 모바일 뒤로 가기는 키 입력 없이 최상위 대화상자에 취소를 요청한다.
      else if (close === "cancel")
        await dialog.evaluate((el: HTMLDialogElement) => el.requestClose());
      else await dialog.getByRole("button", { name: close }).click();
      await expect(dialog).toHaveCount(0);
      await expect(show).toBeFocused();
      await expect(checked).toHaveCount(2);
      await expect(wrong).toHaveCount(0);
      await expect(nickname).toHaveValue("손님");
      await expect(speak).toBeChecked();
      await expect(listen).toBeChecked();
      await expect(submit).toBeEnabled();
    }
    expect(posts).toBe(0);
  });

  test(`${action} 응답이 유실되면 수정 후에도 재전송을 확인해야 한 번 더 보낸다`, async ({
    page,
  }) => {
    const create = action === "만들기";
    await page.setViewportSize({ width: 390, height: 844 });
    let posts = 0;
    let sessions = 0;
    await page.route("**/api/v1/**", (route) => {
      if (route.request().method() === "GET")
        return route.fulfill({ json: preview });
      if (route.request().url().endsWith("/api/v1/guest-sessions")) {
        sessions++;
        return route.fulfill({ status: 204 });
      }
      posts++;
      if (posts === 2)
        return route.fulfill({
          status: 400,
          json: { code: "INVALID_REQUEST" },
        });
      return route.abort("connectionreset");
    });
    await mockNoRoom(page);
    await page.goto(create ? "/rooms/new" : "/i/test-link");
    if (create) {
      await page.getByRole("checkbox", { name: "임시방으로 만들기" }).check();
      await page.getByLabel("방 이름").fill(preview.name);
      await page.getByRole("button", { name: "다음", exact: true }).click();
    }
    await page.getByLabel("닉네임").fill("손님");
    await page.locator('[name="terms_accepted"]').check();
    await page.locator('[name="ai_processing"]').check();
    const submit = page.getByRole("button", { name: action, exact: true });
    await submit.click();
    const alert = page.getByRole("alert");
    await expect(alert).toContainText("결과를 확인할 수 없어요");
    await expect(submit).toHaveCount(0);
    await page.keyboard.press("Enter");
    await page.getByRole("button", { name: "입력 내용 다시 보기" }).click();
    await expect(alert).toHaveCount(0);
    await expect(submit).toBeEnabled();
    await expect(page.locator('[name="nickname"]')).toHaveValue("손님");
    expect(posts).toBe(1);

    await page.getByLabel("닉네임").fill("수정한 손님");
    // 직전 제출 버튼의 위쪽을 연속 클릭해도 다음 확인 버튼이 눌리면 안 된다.
    await submit.dblclick({ position: { x: 55, y: 2 } });
    const confirm = page.getByRole("button", {
      name: create ? "그래도 방 만들기" : "그래도 입장하기",
    });
    await expect(confirm).toBeVisible();
    await page.getByRole("button", { name: "취소", exact: true }).click();
    await expect(submit).toBeEnabled();
    await submit.press("Enter");
    await expect(confirm).toBeVisible();
    expect(posts).toBe(1);

    await confirm.click();
    await expect(alert).toContainText("입력 내용을 확인해 주세요");
    expect(posts).toBe(2);
    expect(sessions).toBe(create ? 2 : 0);
    // 재시도 거절은 최초 요청의 결과를 알려 주지 않는다.
    await page.reload();
    await expect(
      page.getByText(/이전 .*결과를 확인할 수 없어요/),
    ).toBeVisible();
    expect(posts).toBe(2);
  });
}

for (const [width, height] of [
  [375, 667],
  [320, 568],
]) {
  test(`모바일 ${width}×${height}에서 참여자를 펼쳐도 프로필과 설정이 잘리지 않는다`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/rooms/preview");
    await page.getByRole("button", { name: "사이드바 열기" }).click();
    await expect(page.getByLabel("임시방 정보")).toBeVisible();
    const dock = page.getByRole("region", { name: "통화 제어" });
    // 버튼을 누르면 자동으로 스크롤되므로 먼저 전체 노출을 확인한다.
    for (const name of ["내 프로필", "설정"]) {
      const button = dock.getByRole("button", { name, exact: true });
      await expect(button).toBeInViewport({ ratio: 1 });
    }
  });
}

test("임시방 시연에서 기기 점검과 자막 전환, 개인 퇴장과 전원 종료를 서버 요청 없이 구분한다", async ({
  page,
}) => {
  let requests = 0;
  page.on("request", (request) => {
    if (["fetch", "xhr"].includes(request.resourceType())) requests++;
  });
  await page.goto("/rooms/preview");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("기기 점검 후 통화하기").click();
  const start = button("통화 시작 (시연)");
  await expect(start).toBeDisabled();
  await button("마이크 점검").click();
  await expect(start).toBeDisabled();
  await button("스피커 점검").click();
  await start.click();
  await expect(page.getByText("음성 연결됨 · 시연")).toBeVisible();
  await expect(page.getByText("대화 기록 꺼짐")).toBeVisible();
  await expect(button("화면 공유")).toBeDisabled();
  await button("음성 연결 정보").click();
  const info = page.getByRole("group", { name: "음성 연결 정보" });
  await expect(info).toContainText("통화 중 2명");
  await page.keyboard.press("Escape");
  await expect(info).toBeHidden();
  await button("입력 옵션").click();
  const input = page.getByRole("group", { name: "입력 옵션" });
  await expect(input).toContainText("말하기 · 한국어");
  await input.getByRole("button", { name: "마이크 켜기" }).click();
  await expect(button("마이크")).toHaveAttribute("aria-pressed", "true");
  await input.getByRole("button", { name: "마이크 끄기" }).click();
  await expect(button("마이크")).toHaveAttribute("aria-pressed", "false");
  await button("출력 옵션").click();
  await expect(input).toBeHidden();
  const output = page.getByRole("group", { name: "출력 옵션" });
  await expect(output).toContainText("듣기 · 한국어");
  await output.getByRole("button", { name: "원음으로 듣기" }).click();
  await expect(button("통역")).toHaveAttribute("aria-pressed", "false");
  await output.getByRole("button", { name: "번역음으로 듣기" }).click();
  await page.getByRole("heading", { name: "저녁 스쿼드" }).click();
  await expect(output).toBeHidden();
  const captions = button("자막 표시");
  await expect(captions).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("EN → KO")).toHaveCount(2);
  await captions.click();
  await expect(captions).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByText("EN → KO")).toHaveCount(0);
  await expect(button("통역")).toHaveAttribute("aria-pressed", "true");
  await captions.click();
  await expect(captions).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("EN → KO")).toHaveCount(2);
  await button("원문").click();
  await expect(button("원문")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("EN → KO")).toHaveCount(0);
  await button("번역문").click();
  await expect(page.getByText("EN → KO")).toHaveCount(2);
  await button("사이드바 접기").click();
  await expect(button("사이드바 열기")).toBeVisible();
  const controls = page.getByRole("region", { name: "통화 제어" });
  const end = controls.getByRole("button", { name: "방 종료", exact: true });
  await expect(controls).toBeVisible();
  await expect(end).toBeVisible();
  await expect(end).toBeEnabled();
  await expect(button("마이크")).toBeEnabled();
  await expect(button("듣기")).toBeEnabled();
  const me = page
    .getByRole("list", { name: "참여자" })
    .getByRole("listitem")
    .filter({ has: page.getByText("나", { exact: true }) });
  const muted = me.getByRole("img", { name: "마이크 꺼짐" });
  const unmuted = me.getByRole("img", { name: "마이크 켜짐" });
  await expect(me).toContainText("듣는 중");
  await expect(muted).toBeVisible();
  await button("듣기").click();
  await expect(me).toContainText("듣기 꺼짐");
  await expect(muted).toBeVisible();
  await button("마이크").click();
  await expect(unmuted).toBeVisible();
  await expect(me).toContainText("듣기 꺼짐");
  await button("듣기").click();
  await expect(me).toContainText("듣는 중");
  await expect(unmuted).toBeVisible();
  await button("마이크").click();
  await expect(muted).toBeVisible();
  await button("통역").click();
  await expect(button("통역")).toHaveAttribute("aria-pressed", "false");
  await expect(button("번역문")).toBeDisabled();
  await expect(page.getByText(/원음만 듣기/)).toBeVisible();
  await button("사이드바 열기").click();
  await button("홈으로 이동").click();
  await expect(page.getByText(/홈에서도 모의 통화/)).toBeVisible();
  await button("방으로 돌아가기").click();
  await expect(button("통역")).toHaveAttribute("aria-pressed", "false");
  await button("방 종료").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("모든 참여자");
  await button("취소").click();
  await expect(page.getByText("음성 연결됨 · 시연")).toBeVisible();
  await button("방 종료").click();
  await button("방 종료 후 퇴장 (시연)").click();
  await expect(dialog).toContainText("방을 종료하고 퇴장했어요");
  await button("시연에서 돌아가기").click();
  await button("참여자로 보기").click();
  await button("퇴장").click();
  await expect(dialog).toContainText("내 통화만 종료");
  await button("퇴장 (시연)").click();
  await expect(dialog).toContainText("방에서 퇴장했어요");
  await button("시연에서 돌아가기").click();
  await button("방 종료 안내 시연").click();
  await expect(dialog).toContainText("방장이 방을 종료했어요");
  await expect(dialog).toContainText("이전 초대 링크와 코드는 만료");
  await dialog.getByRole("link", { name: "다른 초대 코드 입력" }).click();
  await expect(page).toHaveURL(/screens\/code$/);
  expect(requests).toBe(0);
});

for (const [role, action, destination] of [
  ["방장", "새 방 만들기 시연", "주말 스쿼드"],
  ["참여자", "다른 방 입장 시연", "새벽 듀오"],
]) {
  test(`${role}의 ${action}에서 취소하거나 이동에 실패해도 기존 통화와 자막 설정을 유지한다`, async ({
    page,
  }) => {
    let requests = 0;
    await page.route("**/api/v1/**", (route) => {
      requests++;
      return route.abort();
    });
    const button = (name: string) =>
      page.getByRole("button", { name, exact: true });
    const dialog = page.getByRole("dialog");
    const guest = role === "참여자";
    if (guest) await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/rooms/preview");
    if (guest) await button("참여자로 보기").click();
    await button("기기 점검 후 통화하기").click();
    await button("마이크 점검").click();
    await button("스피커 점검").click();
    await button("통화 시작 (시연)").click();
    await button("자막 표시").click();

    for (const choice of ["취소", "Escape", "닫기", "이동하기"]) {
      if (guest && choice === "이동하기") {
        await button("홈으로 이동").click();
        await expect(page.getByText(/홈에서도 모의 통화/)).toBeVisible();
      }
      await button(action).click();
      await expect(dialog).toHaveAccessibleName("방 이동 확인");
      await expect(dialog).toContainText("저녁 스쿼드");
      await expect(dialog).toContainText(destination);
      await expect(button("이동하기")).toBeInViewport({ ratio: 1 });
      if (choice === "Escape") await page.keyboard.press(choice);
      else await button(choice).click();
      if (choice === "이동하기") {
        await expect(dialog).toHaveAccessibleName("방 이동 실패");
        await expect(dialog.getByRole("alert")).toContainText(destination);
        await expect(button("현재 방으로 돌아가기")).toBeInViewport({
          ratio: 1,
        });
        await button("현재 방으로 돌아가기").click();
      }
      await expect(dialog).toHaveCount(0);
      await expect(
        page.getByRole("heading", { name: "저녁 스쿼드", level: 1 }),
      ).toBeVisible();
      await expect(page.getByText("음성 연결됨 · 시연")).toBeVisible();
      await expect(button("자막 표시")).toHaveAttribute(
        "aria-pressed",
        "false",
      );
      await expect(button(guest ? "퇴장" : "방 종료")).toBeEnabled();
    }
    expect(requests).toBe(0);
  });
}

test("홈의 파티 메뉴를 접고 펼쳐 파티를 찾거나 파티 만들기를 연다", async ({
  page,
}) => {
  await page.goto("/screens/home");
  const toggle = page.getByRole("button", { name: "파티", exact: true });
  const create = page.getByRole("link", { name: "파티 만들기", exact: true });
  const find = page.getByRole("button", { name: "파티 찾기", exact: true });
  const title = page.getByRole("heading", { name: "파티 찾기", level: 1 });

  async function expectClosed() {
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(create).toBeHidden();
    await expect(find).toBeHidden();
  }

  async function expand() {
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(create).toHaveCount(1);
    await expect(create).toBeVisible();
    await expect(find).toBeVisible();
  }

  await expectClosed();
  await expand();
  await expect(create).toHaveAttribute("href", "/rooms/new");
  await expect(create.getByRole("button")).toHaveCount(0);
  const plus = create.locator("svg").last();
  await expect(plus).toBeVisible();
  await expect(plus).toHaveAttribute("aria-hidden", "true");
  await expect(plus).toHaveCSS("width", "16px");
  await expect(plus).toHaveCSS("height", "16px");
  await title.hover();
  await expect(find).toHaveCSS(
    "background-color",
    await create.evaluate((link) => getComputedStyle(link).backgroundColor),
  );
  await toggle.click();
  await expectClosed();
  await expand();
  await page.keyboard.press("Escape");
  await expectClosed();
  await expand();
  await title.click();
  await expectClosed();
  await expand();
  await find.click();
  await expectClosed();
  await expect(page).toHaveURL(/screens\/home$/);
  await expect(title).toBeVisible();
  await expand();
  await create.click();
  await expect(page).toHaveURL(/rooms\/new$/);
  await expect(
    page.getByRole("dialog", { name: "파티 만들기", exact: true }),
  ).toBeVisible();
});

test("데스크톱에서 사이드바를 접어도 모바일에서 파티 메뉴로 임시 방을 만들 수 있다", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/screens/home");
  const toggle = page.getByRole("button", { name: "파티", exact: true });
  await expect(toggle).toBeVisible();
  await page.getByRole("button", { name: "사이드바 접기" }).click();
  await expect(toggle).toBeHidden();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(toggle).toBeVisible();
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await page.getByRole("link", { name: "파티 만들기", exact: true }).click();
  await expect(
    page.getByRole("dialog", { name: "파티 만들기", exact: true }),
  ).toBeVisible();
});

test("임시방 선택을 복원하면 입력값이 유지되고 서버 파티 설정 전환은 생성 요청을 보내지 않는다", async ({
  page,
}) => {
  let posts = 0;
  page.on("request", (request) => {
    if (request.method() === "POST") posts++;
  });
  await page.goto("/rooms/new");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toHaveAccessibleName("파티 만들기");
  const temporary = dialog.getByRole("checkbox", { name: "임시방으로 만들기" });
  const server = dialog.getByRole("combobox", { name: "서버 선택" });
  const next = dialog.getByRole("button", { name: "서버 파티 설정" });
  const room = dialog.getByLabel("방 이름");
  const nickname = dialog.getByLabel("닉네임");
  const terms = dialog.locator('[name="terms_accepted"]');
  const consent = dialog.locator('[name="ai_processing"]');
  const profile = dialog.getByRole("button", { name: "다음", exact: true });
  const back = dialog.getByRole("button", { name: "이전", exact: true });
  await expect(temporary).not.toBeChecked();
  await expect(server).toBeVisible();
  await expect(server).toHaveValue("");
  await expect(next).toBeDisabled();
  await expect(dialog.getByRole("button", { name: "취소" })).toBeVisible();
  await expect(room).toBeHidden();
  await temporary.check();
  await expect(server).toBeHidden();
  await expect(nickname).toBeHidden();
  await room.fill("듀오 연습");
  await dialog.locator('[name="game"]').selectOption("valorant");
  const less = dialog.getByRole("button", { name: "한 명 줄이기" });
  await less.click();
  await less.click();
  await dialog.locator('[name="visibility"]').selectOption("public");
  await profile.click();
  await expect(room).toBeHidden();
  await nickname.fill("방장");
  await terms.check();
  await consent.check();
  await back.click();
  await temporary.uncheck();
  await expect(server).toBeVisible();
  await expect(next).toBeVisible();
  await expect(room).toBeHidden();
  await temporary.check();
  await expect(server).toBeHidden();
  await expect(next).toBeHidden();
  await expect(room).toHaveValue("듀오 연습");
  await expect(dialog.locator('[name="game"]')).toHaveValue("valorant");
  await expect(dialog.locator('[name="capacity"]')).toHaveValue("2");
  await expect(dialog.locator('[name="visibility"]')).toHaveValue("public");
  await profile.click();
  await expect(nickname).toHaveValue("방장");
  await expect(terms).toBeChecked();
  await expect(consent).toBeChecked();
  await back.click();
  await temporary.uncheck();
  const selected = "오버워치 2";
  await server.selectOption({ label: selected });
  await next.click();
  await expect(page).toHaveURL(/screens\/party-confirm$/);
  await expect(dialog).toContainText(selected);
  await expect(dialog.getByLabel("파티 이름")).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  const create = dialog.getByRole("button", {
    name: "파티 만들기",
    exact: true,
  });
  await expect(create).toBeVisible();
  await expect(create).toBeInViewport({ ratio: 1 });
  expect(posts).toBe(0);
});
