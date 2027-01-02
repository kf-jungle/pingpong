import { expect, test, type Page } from "@playwright/test";
import notice from "../../contracts/examples/guest-consent-v6.json" with { type: "json" };
import detail from "../../contracts/room/detail.response.json" with { type: "json" };

// 프런트 단독 테스트에서는 응답만 대체한다. 실제 세션과 DB 검증은 GuestConsentTests에서 수행한다.
async function mockGuestReceipts(page: Page) {
  await page.route("**/api/v1/guest-consents**", async (route) => {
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
test("오류가 난 파티 코드를 다시 입력한 후 게스트 프로필과 동의를 확인한다", async ({
  page,
}) => {
  await page.route("**/api/v1/invites/*", (route) =>
    route.request().url().endsWith("/012345")
      ? route.fulfill({
          json: {
            name: "스쿼드 1",
            game: "pubg",
            map: null,
            langs: ["ko"],
            participants: 3,
            capacity: 4,
          },
        })
      : route.fulfill({ status: 404, json: { code: "INVITE_NOT_FOUND" } }),
  );
  await page.goto("/screens/home");
  await page.locator("[data-code]").fill("123456");
  await page.getByRole("button", { name: "초대 확인" }).click();
  await expect(page).toHaveURL(/code-error$/);
  await expect(page.getByRole("alert")).toContainText("다시 확인");
  await page.locator("[data-code]").fill("012345");
  await expect(page.getByRole("alert")).toBeHidden();
  await page.getByRole("button", { name: "초대 확인" }).click();
  await expect(page.locator(".room-banner")).toContainText("3/4");
  await page.getByLabel("닉네임").fill("손님");
  await page.getByRole("button", { name: "임시방 입장" }).click();
  await expect(page.locator("[name=ai_processing]:invalid")).toBeVisible();
  await expect(page.locator("[name=terms_accepted]:invalid")).toBeVisible();
  await page.locator("[name=ai_processing]").check();
  await page.getByRole("button", { name: "임시방 입장" }).click();
  await expect(page.locator("[name=terms_accepted]:invalid")).toBeVisible();
});
test("홈에서 만석인 파티를 조회하고 빈자리가 나면 프로필을 한 번만 입력한다", async ({
  page,
}) => {
  let participants = 2;
  await page.route("**/api/v1/invites/012345", (route) =>
    route.fulfill({
      json: {
        name: "연습 파티",
        game: "pubg",
        map: null,
        langs: ["ko"],
        participants,
        capacity: 2,
      },
    }),
  );
  await page.goto("/screens/home");
  await page.getByLabel("초대 코드").fill("012-345");
  await page.getByRole("button", { name: "초대 확인" }).click();
  await expect(page.getByRole("alert")).toContainText("가득");
  await expect(page.getByLabel("닉네임")).toBeHidden();
  participants = 1;
  await page.getByRole("button", { name: "빈자리 다시 확인" }).click();
  await expect(page.locator(".room-banner")).toContainText("1/2");
  await expect(page.getByLabel("닉네임")).toBeVisible();
  await expect(page.getByRole("checkbox")).toHaveCount(5);
  const all = page.getByRole("checkbox", { name: "전체 동의", exact: true });
  await expect(all).toHaveCount(1);
  await expect(page.getByRole("checkbox", { name: /^필수/ })).toHaveCount(2);
  await expect(
    page.getByRole("checkbox", { name: /^선택.*대화 기록 저장/ }),
  ).toHaveCount(1);
  const voice = page.getByRole("checkbox", {
    name: /^선택 내 목소리로 통역하기.*3초 녹음.*퇴장 시 삭제/,
  });
  await expect(voice).not.toBeChecked();
  await all.check();
  await expect(voice).toBeChecked();
  await voice.uncheck();
  await expect(all).not.toBeChecked();
});
test("서버 예시와 게스트 기기 점검은 파티 코드와 별개로 동작한다", async ({
  page,
}) => {
  await page.goto("/screens/code");
  await page.locator("[data-code]").fill("7K2-M9Q");
  await page.getByRole("button", { name: "초대 확인" }).click();
  await mockGuestReceipts(page);
  await page.getByLabel("닉네임").fill("손님");
  await page.getByRole("button", { name: /필수 항목 모두/ }).click();
  await expect(page).toHaveURL(/guest-board$/);
  await page.locator('[data-listing="5"].server-party .join-voice').click();
  await expect(page).toHaveURL(/guest-check$/);
  await page.getByRole("button", { name: /필수 항목 모두/ }).click();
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

test("오류가 난 파티 코드를 다시 입력한 후 게스트 점검을 거쳐 입장한다", async ({
  page,
}) => {
  await mockGuestReceipts(page);
  await page.goto("/screens/code");
  await page.route("**/api/v1/invites/123456", (route) =>
    route.fulfill({ status: 404, json: { code: "INVITE_NOT_FOUND" } }),
  );
  await page.locator("[data-code]").fill("123456");
  await page.getByRole("button", { name: "초대 확인" }).click();
  await expect(page).toHaveURL(/code-error$/);
  await page.locator("[data-code]").fill("/demo-party-invite");
  await page.getByRole("button", { name: "초대 확인" }).click();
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
  const retryRequest = page.waitForRequest("**/api/v1/guest-consents");
  await join.click();
  expect((await retryRequest).postDataJSON()).toMatchObject({
    mode: "SPEAK",
    ai_processing: true,
    ai_checked: true,
  });
  const mic = page.locator('[data-ctl="mic"]').first();
  await expect(mic).toHaveAttribute("aria-pressed", "false");
  await mic.click();
  await expect(page.getByRole("alert")).toContainText("권한을 허용");
  await expect(mic).toHaveAttribute("aria-pressed", "false");
  await expect(page).toHaveURL(/party-call$/);
  await page.getByText("마이크 권한 설정 방법").click();
  await expect(page.getByText(/기기 설정에서 PingPong/)).toBeVisible();
  await expect(page.getByText(/브라우저의 사이트 설정/)).toBeVisible();
  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = async () => new MediaStream();
  });
  await page.keyboard.press("F8");
  await expect(page.getByRole("alert")).toHaveCount(0);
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
  await expect(page.locator(".guest-detail")).toContainText("직접 켤 때만");
  const details = page.locator(".guest-detail");
  await expect(details).toContainText("AI 모델 서버로 보내지 않습니다");
  await expect(details).toContainText(
    "참여자가 방 용어집에 등록한 관련 용어와 뜻",
  );
  await expect(details).toContainText("이전 번역문");
  await expect(details).toContainText("말하는 언어로 등록된 용어 전체");
  await page.locator(".guest-history summary").click();
  await expect(page.locator(".guest-history")).toContainText("24시간");
  await expect(page.locator(".guest-history")).toContainText(
    "동의문 버전 " + notice.version,
  );
  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      document.body.dataset.mic = "requested";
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
  const speakRequest = page.waitForRequest("**/api/v1/guest-consents");
  await page
    .getByRole("button", { name: "필수 항목 모두 동의하고 입장하기" })
    .click();
  expect((await speakRequest).postDataJSON()).toMatchObject({
    mode: "SPEAK",
    ai_processing: true,
    ai_checked: false,
  });
  await expect(page).toHaveURL(/party-call$/);
  await expect(page.locator("body")).not.toHaveAttribute("data-mic", /.+/);
  await page.locator('[data-ctl="mic"]').first().click();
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
  // 수신 언어(EN)를 기준으로 팀원 설정의 같은 언어 여부를 판단한다.
  await page.locator('.sy-person[data-person="mia"]').click();
  await expect(page.locator(".member-card")).toContainText("같은 언어 · 원음");
  await expect(
    page.locator('.member-card [data-track="translated"]'),
  ).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.locator('.sy-person[data-person="seo"]').click();
  await expect(page.locator(".member-card")).not.toContainText(
    "같은 언어 · 원음",
  );
  await expect(
    page.locator('.member-card [data-track="translated"]'),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await page.locator('.sy-person[data-person="ken"]').click();
  await expect(
    page.locator('.member-card [data-track="translated"]'),
  ).toBeVisible();
});

test("마이크가 없으면 음소거로 계속 참여한다", async ({ page }) => {
  await mockGuestReceipts(page);
  let saves = 0;
  page.on("request", (req) => {
    if (req.url().endsWith("/guest-consents")) saves++;
  });
  await page.goto("/screens/guest");
  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      throw new DOMException("", "NotFoundError");
    };
  });
  await expect(page.getByRole("button", { name: /듣기만/ })).toHaveCount(0);
  await page.getByRole("button", { name: /필수 항목 모두/ }).click();
  await expect(page).toHaveURL(/party-call$/);
  await expect(page.locator('.corner [data-ctl="mic"]').first()).toBeVisible();
  await page.keyboard.press("F8");
  await expect(page.getByRole("alert")).toContainText("마이크 연결");
  await expect(page.locator('[data-ctl="mic"]').first()).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await expect(page).toHaveURL(/party-call$/);
  expect(saves).toBe(1);
});

test("동의 저장 실패 시 입장을 막고 같은 선택을 재시도한다", async ({
  page,
}) => {
  let eventId = "";
  await page.route("**/api/v1/guest-consents", async (route) => {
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

test("권한 요청 중 중복 입력을 막고 퇴장 뒤 허용된 트랙을 해제한다", async ({
  page,
}) => {
  await mockGuestReceipts(page);
  await page.goto("/screens/guest");
  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = () =>
      new Promise((resolve) => {
        document.body.dataset.requests = String(
          Number(document.body.dataset.requests ?? 0) + 1,
        );
        window.addEventListener(
          "allow-mic",
          () => {
            const stream = new AudioContext().createMediaStreamDestination()
              .stream;
            resolve(stream);
            setTimeout(() => {
              document.body.dataset.track =
                stream.getAudioTracks()[0].readyState;
            }, 0);
          },
          { once: true },
        );
      });
  });
  await page.getByRole("button", { name: /필수 항목 모두/ }).click();
  const mic = page.locator('.corner [data-ctl="mic"]').first();
  await mic.click();
  await expect(mic).toBeDisabled();
  await page.keyboard.press("F8");
  await expect(page.locator("body")).toHaveAttribute("data-requests", "1");
  await page.locator(".corner-leave").first().click();
  await expect(page).toHaveURL(/call-leave$/);
  await page.evaluate(() => window.dispatchEvent(new Event("allow-mic")));
  await expect(page.locator("body")).toHaveAttribute("data-track", "ended");
});

test("일반 온보딩에서도 마이크 테스트 없이 진행할 수 있다", async ({
  page,
}) => {
  await page.goto("/screens/consent");
  await page
    .getByRole("checkbox", { name: /음성 사용 및 AI 통역 처리/ })
    .check();
  await page.getByRole("button", { name: "다음" }).click();
  await expect(
    page.getByRole("button", { name: "마이크 테스트" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "다음" }).click();
  await expect(page).toHaveURL(/home$/);
});

test("초대 입장은 동의와 언어를 전송하고 성공 응답의 방 토큰으로 기록 동의를 바꾼다", async ({
  page,
}) => {
  let attempts = 0;
  let demoCalls = 0;
  let voiceRequests = 0;
  page.on("request", (r) => {
    if (r.url().includes("/guest-consents")) demoCalls++;
    if (r.url().endsWith("/rooms/r_7/livekit-token")) voiceRequests++;
  });
  await page.route("**/api/v1/invites/004211", (route) =>
    route.fulfill({
      json: {
        name: "초대받은 방",
        game: "pubg",
        map: null,
        participants: 1,
        capacity: 2,
        langs: ["en"],
      },
    }),
  );
  await page.route("**/api/v1/invites/004211/join", (route) => {
    attempts++;
    if (attempts === 1)
      return route.fulfill({ status: 501, json: { code: "NOT_IMPLEMENTED" } });
    if (attempts === 2)
      return route.fulfill({ status: 409, json: { code: "ROOM_FULL" } });
    return route.fulfill({
      status: 201,
      json: {
        room_id: "r_7",
        participant_id: "p_2",
        room_token: "test-room-token",
        livekit_token: "test-livekit-token",
      },
    });
  });
  await page.route("**/api/v1/rooms/r_7/glossary", (route) => {
    expect(route.request().method()).toBe("GET");
    expect(route.request().headers().authorization).toBe(
      "Bearer test-room-token",
    );
    return route.fulfill({ json: { items: [] } });
  });
  await page.route("**/api/v1/rooms/r_7/participants/me/consents", (route) =>
    route.fulfill({ json: route.request().postDataJSON() }),
  );
  // 입장과 상세 조회에 사용한 가상 참여자로 같은 방 소켓도 인증한다.
  await page.routeWebSocket("**/ws/rooms/r_7", (socket) =>
    socket.onMessage(() =>
      socket.send(
        JSON.stringify({
          type: "auth.ok",
          data: { room_id: "r_7", participant_id: "p_2" },
        }),
      ),
    ),
  );
  await page.route("**/api/v1/rooms/r_7", (route) =>
    route.fulfill({
      json: {
        ...detail,
        room: { ...detail.room, name: "초대받은 방", capacity: 2 },
        my_participant_id: "p_2",
      },
    }),
  );
  await page.goto("/screens/code");
  await page.locator("[data-code]").fill("004211");
  await page.locator('[data-go="code-ok"]').click();
  await expect(
    page.getByRole("heading", { name: "초대받은 방" }),
  ).toBeVisible();
  await expect(page.getByText("게스트 초대 · 실제 방 입장")).toBeVisible();
  await expect(page.locator(".guest-notice")).toContainText(
    "음성이 통화 및 AI 통역을 위해 처리될 수 있어요",
  );
  await page.getByRole("button", { name: "게스트 이용약관 보기" }).click();
  await expect(page.locator(".guest-detail").first()).toContainText(
    "실제 통화방에 입장합니다",
  );
  await page
    .getByRole("button", { name: "음성 사용 및 AI 통역 처리 동의 보기" })
    .click();
  const realConsent = page.locator(".guest-detail").last();
  await expect(realConsent).toContainText("음성 사용과 AI 통역 처리에 동의");
  await expect(realConsent).toContainText(
    "개인 목소리 등록·복제와 대화 기록 저장은 선택",
  );
  await expect(realConsent).toContainText("용어집에 등록한 관련 용어와 뜻");
  await expect(realConsent).not.toContainText(
    "실제 AI 처리나 목소리 등록·복제에 사용하지 않습니다",
  );
  await page.locator(".guest-history summary").click();
  await expect(page.locator(".guest-history")).toContainText(
    "동의문 버전 room-entry-v5",
  );
  await expect(page.locator(".guest-history")).not.toContainText(
    notice.version,
  );
  await page.getByLabel("닉네임").fill("테스트");
  await page.getByLabel("내가 말할 언어").selectOption("ja");
  await page.getByLabel("통역을 들을 언어").selectOption("en");
  const submit = page.getByRole("button", { name: /필수 항목 모두/ });
  await submit.click();
  await expect(page.getByRole("alert")).toContainText("준비 중");
  await submit.click();
  await expect(page.getByRole("alert")).toContainText("정원");
  await page.getByRole("button", { name: "빈자리 다시 확인" }).click();
  const join = page.waitForRequest("**/invites/004211/join");
  await submit.click();
  const request = await join;
  expect(request.method()).toBe("POST");
  expect(request.postDataJSON()).toEqual({
    request_id: expect.stringMatching(/^[0-9a-f-]{36}$/),
    notice_version: "room-entry-v5",
    terms_accepted: true,
    nickname: "테스트",
    speak_lang: "ja",
    listen_lang: "en",
    consents: { ai_processing: true, voice_sample: false, transcript: false },
  });
  await expect(page).toHaveURL(/rooms\/current$/);
  await expect(
    page.getByRole("heading", { name: "초대받은 방", exact: true }),
  ).toBeVisible();
  const dock = page.getByRole("region", { name: "통화 제어" });
  await expect(dock.getByText("음성 연결 대기")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "통화 연결", exact: true }),
  ).toBeEnabled();
  await expect(
    page.getByRole("button", { name: "마이크", exact: true }),
  ).toHaveCount(0);
  await expect(dock.getByRole("group", { name: "통화 도구" })).toHaveCount(0);
  await expect(page.getByText("추가 용어 없음")).toBeVisible();
  const consent = page.getByRole("button", { name: "대화 기록 동의 설정" });
  await expect(consent).toHaveCount(0);
  await page.getByRole("button", { name: "설정", exact: true }).click();
  await consent.click();
  const change = page.waitForRequest("**/rooms/r_7/participants/me/consents");
  const toggle = page.getByRole("switch", { name: "현재 방 대화 기록 동의" });
  await toggle.click();
  const put = await change;
  expect(put.method()).toBe("PUT");
  expect(put.headers().authorization).toBe("Bearer test-room-token");
  expect(put.postDataJSON()).toEqual({
    ai_processing: true,
    voice_sample: false,
    transcript: true,
  });
  await expect(toggle).toBeChecked();
  expect(demoCalls).toBe(0);
  expect(voiceRequests).toBe(0);
});
