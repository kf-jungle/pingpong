import { expect, test, type Page } from "@playwright/test";
import notice from "../../contracts/examples/guest-consent-v3.json" with { type: "json" };

// 프런트 단독 테스트에서는 응답만 대체한다. 실제 세션과 DB 검증은 GuestConsentTests에서 수행한다.
async function mockGuestReceipts(page: Page) {
  await page.route("**/api/v1/local/guest-consents**", async (route) => {
    const request = route.request();
    const body = request.postDataJSON();
    expect(body.notice_version).toBe(notice.version);
    const entryId =
      request.method() === "POST"
        ? body.event_id
        : new URL(request.url()).pathname.split("/").at(-2);
    await route.fulfill({
      json: {
        entry_id: entryId,
        notice_version: notice.version,
        transcript: body.transcript ?? false,
      },
    });
  });
}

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
  await mockGuestReceipts(page);
  await page.goto("/screens/code");
  await page.locator("[data-code]").fill("123456");
  await page.getByRole("button", { name: "서버 입장" }).click();
  await expect(page).toHaveURL(/code-error$/);
  await page.locator("[data-code]").fill("012345");
  await page.getByRole("button", { name: "서버 입장" }).click();
  await expect(page.locator(".x-gp")).toContainText("3/4");
  const terms = page.getByRole("checkbox", { name: /게스트 이용약관/ });
  const ai = page.getByRole("checkbox", { name: /음성 사용 및 AI 통역 처리/ });
  await expect(page.getByRole("checkbox")).toHaveCount(2);
  await expect(terms).not.toBeChecked();
  await expect(ai).not.toBeChecked();
  await expect(
    page.getByRole("button", { name: "필수 항목 모두 동의하고 입장하기" }),
  ).toBeVisible();
  await terms.check();
  await expect(
    page.getByRole("button", { name: "남은 필수 항목에 동의하고 입장하기" }),
  ).toBeVisible();
  await ai.check();
  const join = page.getByRole("button", { name: "입장하기", exact: true });
  await expect(join).toBeVisible();
  await terms.uncheck();
  await expect(join).toHaveCount(0);
  await terms.check();
  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      throw new DOMException("", "NotAllowedError");
    };
  });
  await join.click();
  await expect(page.getByRole("alert")).toContainText("마이크를 허용");
  await expect(page).toHaveURL(/code-ok$/);
  await expect(page.getByRole("alert")).not.toContainText("주소창");
  await page.getByText("마이크 권한 설정 방법").click();
  await expect(page.getByText(/기기 설정에서 PingPong/)).toBeVisible();
  await expect(page.getByText(/브라우저의 사이트 설정/)).toBeVisible();
  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = async () => new MediaStream();
  });
  const retryRequest = page.waitForRequest("**/api/v1/local/guest-consents");
  await join.click();
  expect((await retryRequest).postDataJSON()).toMatchObject({
    mode: "SPEAK",
    ai_processing: true,
    ai_checked: true,
  });
  const mic = page.locator('[data-ctl="mic"]').first();
  await expect(mic).toHaveAttribute("aria-pressed", "true");
  await mic.click();
  await expect(mic).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator(".sy-head")).toContainText("스쿼드 1");
  await page.locator('[data-ui="settings"]').first().click();
  await page.getByRole("button", { name: "개인정보와 차단" }).click();
  const transcript = page.getByRole("switch", {
    name: "현재 방 대화 기록 동의",
  });
  await expect(transcript).not.toBeChecked();
  await transcript.click();
  await expect(transcript).toBeChecked();
  await transcript.click();
  await expect(transcript).not.toBeChecked();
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

test("게스트는 프로필과 언어를 고른 뒤 일괄 동의 한 번으로 바로 입장한다", async ({
  page,
}) => {
  await mockGuestReceipts(page);
  await page.goto("/screens/guest");
  await page.getByLabel("닉네임").fill("바로입장");
  await page.getByLabel("내가 말할 언어").selectOption("ja");
  await page.getByLabel("통역을 들을 언어").selectOption("en");
  await page
    .getByRole("button", { name: /음성 사용 및 AI 통역 처리 동의 보기/ })
    .click();
  await expect(page.locator(".guest-detail")).toContainText(
    "마이크를 허용해야",
  );
  await page.locator(".guest-history summary").click();
  await expect(page.locator(".guest-history")).toContainText("24시간");
  await expect(page.locator(".guest-history")).toContainText("동의문 버전");
  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const stream = new AudioContext().createMediaStreamDestination().stream;
      const track = stream.getAudioTracks()[0];
      const stop = track.stop.bind(track);
      track.stop = () => {
        stop();
        document.body.dataset.mic = track.readyState;
      };
      return stream;
    };
  });
  const speakRequest = page.waitForRequest("**/api/v1/local/guest-consents");
  await page
    .getByRole("button", { name: "필수 항목 모두 동의하고 입장하기" })
    .click();
  expect((await speakRequest).postDataJSON()).toMatchObject({
    mode: "SPEAK",
    ai_processing: true,
    ai_checked: false,
  });
  await expect(page).toHaveURL(/party-call$/);
  await expect(page.locator("body")).toHaveAttribute("data-mic", "ended");
  await expect(
    page.locator(".corner-own .identity-copy").first(),
  ).toContainText("바로입장");
  await expect(page.locator('.sy-person[data-person="me"]')).toHaveAttribute(
    "title",
    "바로입장 · JA",
  );
  await expect(
    page.locator('.rev-presence[data-person="me"]').first(),
  ).toHaveAttribute("title", /바로입장 · JA/);
  await expect(page.locator('[data-go="set-translate"]').first()).toContainText(
    "영어",
  );
});

test("마이크가 없으면 동의 저장과 음성방 입장을 막는다", async ({ page }) => {
  let saves = 0;
  page.on("request", (req) => {
    if (req.url().endsWith("/local/guest-consents")) saves++;
  });
  await page.goto("/screens/guest");
  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      throw new DOMException("", "NotFoundError");
    };
  });
  await expect(page.getByRole("button", { name: /듣기만/ })).toHaveCount(0);
  await page.getByRole("button", { name: /필수 항목 모두/ }).click();
  await expect(page.getByRole("alert")).toContainText("마이크 연결");
  await expect(page).toHaveURL(/guest$/);
  expect(saves).toBe(0);
});

test("동의 저장 실패 시 입장을 막고 같은 선택을 재시도한다", async ({
  page,
}) => {
  let eventId = "";
  await page.route("**/api/v1/local/guest-consents", async (route) => {
    const data = route.request().postDataJSON();
    expect(data).toMatchObject({
      mode: "SPEAK",
      terms_accepted: true,
      ai_processing: true,
      ai_checked: false,
    });
    expect(data).not.toHaveProperty("nickname");
    expect(data).not.toHaveProperty("code");
    if (!eventId) {
      eventId = data.event_id;
      return route.fulfill({ status: 503, json: { code: "INTERNAL_ERROR" } });
    }
    expect(data.event_id).toBe(eventId);
    return route.fulfill({
      json: {
        entry_id: eventId,
        notice_version: data.notice_version,
        transcript: false,
      },
    });
  });
  await page.goto("/screens/guest");
  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = async () => new MediaStream();
  });
  const join = page.getByRole("button", { name: /필수 항목 모두/ });
  await join.click();
  await expect(page.getByRole("alert")).toContainText("저장하지 못했어요");
  await expect(page).toHaveURL(/guest$/);
  await join.click();
  await expect(page).toHaveURL(/party-call$/);
});
