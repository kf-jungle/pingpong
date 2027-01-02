import { expect, test, type Page } from "@playwright/test";

async function channel(page: Page, name: string) {
  await page.locator('[data-channel="' + name + '"] .sy-item').click();
}
async function newChannel(page: Page, name: string) {
  await page.getByRole("button", { name: "채팅 채널 추가" }).click();
  await page.locator("[name=channel]").fill(name);
  await page.getByRole("button", { name: "채팅방 만들기" }).click();
}
test("새 음성 채널도 기존 파티방 후보에 나타나고 선택한 방의 인원을 갱신한다", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator('[aria-label="음성 채널 추가"]').click();
  await page.locator("[name=channel-name]").fill("금요일 스쿼드");
  await page.locator("[role=dialog] .dlg-f .pri").click();
  await page.locator(".party-summary [data-go=party-confirm]").click();
  await page.locator("[value=existing]").check();
  const select = page.locator("[name=existing]");
  await expect(select).toContainText("금요일 스쿼드");
  const value = await select
    .locator("option")
    .filter({ hasText: "금요일 스쿼드" })
    .getAttribute("value");
  await select.selectOption(value!);
  await page.locator("[role=dialog] .dlg-f .pri").click();
  await page.locator("[role=dialog] [data-tab=board]").last().click();
  await expect(page.locator(".corner-room")).toContainText("금요일 스쿼드");
});
test("채널 이름이 내부 키와 같아도 대화 내용이 섞이지 않는다", async ({
  page,
}) => {
  await page.goto("/screens/dm");
  await page.locator(".cb input").fill("개인 대화 예시");
  await page.locator(".cb input").press("Enter");
  await page.locator(".sy-back").click();
  await newChannel(page, "Alex");
  await expect(page.locator(".feed-scroll")).not.toContainText(
    "개인 대화 예시",
  );
  await newChannel(page, "constructor");
  await expect(page.locator(".ph-t h1")).toHaveText("constructor");
});
test("메시지의 수정·반응·삭제는 채널을 오가도 유지된다", async ({ page }) => {
  await page.goto("/screens/channel-text");
  const post = page.locator('[data-post-key="row4"]');
  await post.hover();
  await post.locator("[data-msg-action=edit]").click();
  const editor = page.getByRole("textbox", { name: "메시지 수정" });
  await editor.fill("수정한 메시지");
  await editor.press("Enter");
  await post.hover();
  await post.locator("[data-react]").click();
  await channel(page, "잡담");
  await channel(page, "일반");
  await expect(post).toContainText("수정한 메시지");
  await expect(post.locator(".rx")).toContainText("1");
  await post.hover();
  await post.locator("[data-msg-action=delete]").click();
  await page.getByRole("button", { name: "삭제 확인" }).click();
  await expect(post).toHaveCount(0);
});
test("일반 채팅의 답장은 선택한 메시지를 가리키고 답글 수가 증가한다", async ({
  page,
}) => {
  await page.goto("/screens/channel-text");
  const post = page.locator('[data-post-key="row1"]');
  const text = await post.locator(".rev-main").innerText();
  await post.hover();
  await post.locator('[data-msg-action="reply"]').click();
  await expect(page.locator(".panel.wide")).toContainText(text);
  await page.locator(".panel .cb input").fill("확인했어요");
  await page.locator(".panel .cb input").press("Enter");
  await page.getByRole("button", { name: "스레드 닫기" }).click();
  await expect(post.locator(".thr")).toContainText("답글 1개");
});
test("용어집을 닫으면 열었던 채팅방으로 복귀하고 방 전용 용어는 다른 방에 보이지 않는다", async ({
  page,
}) => {
  await page.goto("/screens/channel-text");
  await page.locator(".sy-account [data-ui=terms]").first().click();
  await expect(page.locator(".pa-words")).toContainText("노란 집");
  await page.locator(".sy-drawer [data-ui=close]").click();
  await expect(page).toHaveURL(/channel-text$/);
  await page.locator('[data-room-id="6"] .sy-room').click();
  await page.locator(".pre .pri").click();
  await page.locator(".sy-head [data-ui=terms]").click();
  await expect(page.locator(".pa-words")).not.toContainText("노란 집");
  await expect(page.locator(".pa-words")).toContainText("빨간 창고");
});
test("기록 동의 도중 닫았다가 돌아오면 남은 동의만 요청하고 중도 참여는 기록을 정지한다", async ({
  page,
}) => {
  await page.goto("/");
  const record = page.locator(".sy-head [data-pp=records]");
  await record.click();
  await page.locator("[data-confirm]").click();
  await page.locator('[data-pp="agree:me"]').click();
  await page.locator(".dlg-h [data-dismiss]").click();
  await record.click();
  await expect(page.locator('[data-pp="agree:me"]')).toHaveCount(0);
  await page.locator('[data-pp="agree:alex"]').click();
  await page.locator("[data-pp=later]").click();
  await page.locator(".dlg-h [data-dismiss]").click();
  await record.click();
  await page.locator('[data-pp="deny:haru"]').click();
  await expect(page).toHaveURL(/rec-refuse$/);
});
test("1대1 대화 메뉴는 요청한 때에만 화면 안에 열린다", async ({ page }) => {
  await page.goto("/screens/dm");
  await expect(page.locator(".pop.t-r")).toBeHidden();
  await page.locator('[aria-label="대화 정리"]').click();
  await expect(page.getByRole("menu")).toBeInViewport({ ratio: 1 });
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toBeHidden();
  await expect(page).toHaveURL(/dm$/);
});
test("가입 때 목소리 등록을 묻지 않고 세 번째 단계에서 홈으로 이동한다", async ({
  page,
}) => {
  await page.goto("/screens/consent");
  await expect(page.getByLabel("3단계 중 2단계")).toBeVisible();
  await expect(page.getByRole("checkbox", { name: /목소리 등록/ })).toHaveCount(
    0,
  );
  await page
    .getByRole("checkbox", { name: /음성 사용 및 AI 통역 처리/ })
    .click();
  await page.getByRole("button", { name: "다음" }).click();
  await expect(page.getByLabel("3단계 중 3단계")).toBeVisible();
  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = async () =>
      new MediaStream([
        new AudioContext()
          .createMediaStreamDestination()
          .stream.getAudioTracks()[0],
      ]);
  });
  await page.getByRole("button", { name: "마이크 테스트" }).click();
  await expect(page.getByRole("progressbar")).toBeVisible();
  await page.locator(".gt-f .pri").click();
  await expect(page).toHaveURL(/home$/);
});
test("다른 서버로 전환할 때 보드의 서버 이름과 채팅 내역도 함께 바뀐다", async ({
  page,
}) => {
  await page.goto("/screens/channel-text");
  const input = page.locator(".cb input");
  await input.fill("서버 안에서만");
  await input.press("Enter");
  await page.locator(".sy-server [data-ui=servers]").click();
  await page.locator('.sy-menu [data-server="1"]').click();
  await expect(page.locator(".sy-board h1")).toContainText("오버워치 2");
  await channel(page, "일반");
  await expect(page.locator(".feed-scroll")).not.toContainText("서버 안에서만");
});

test("네 명이 있는 스쿼드에서는 네 번째 동의 전까지 기록을 시작하지 않는다", async ({
  page,
}) => {
  await page.goto("/screens/party-board");
  await page.locator('[data-listing="5"].server-party .join-voice').click();
  await page.locator(".sy-head [data-pp=records]").click();
  await expect(page.locator(".dlg-b")).toContainText("스쿼드 1");
  await page.locator("[data-confirm]").click();
  for (const id of ["ken", "mia", "me"]) {
    await page.locator('[data-pp="agree:' + id + '"]').click();
  }
  await expect(page.locator(".dlg-b")).toContainText("3/4");
  await expect(page.locator("[data-pp=query]")).toHaveCount(0);
  await page.locator('[data-pp="agree:seo"]').click();
  await expect(page.locator(".dlg-b")).toContainText("4/4");
  await expect(page.locator("[data-pp=query]")).toBeVisible();
});
test("초대 코드 재발급과 비활성화가 다음 코드 확인에도 반영된다", async ({
  page,
}) => {
  await page.goto("/screens/invite-active");
  const number = page.locator(".ivc .num");
  const oldCode = await number.innerText();
  await page.locator("[name=ttl]").selectOption("1");
  await page.locator("[data-pp=reissue]").click();
  await page.locator("[data-confirm]").click();
  await expect(number).not.toHaveText(oldCode);
  const newCode = await number.innerText();
  await expect(page.locator("[name=ttl]")).toHaveValue("1");
  await page.locator("[data-pp=revoke]").click();
  await page.locator("[data-confirm]").click();
  await expect(page.locator("[data-visit]")).toBeDisabled();
  await page.keyboard.press("m");
  await page.locator('a[href="/screens/code"]').click();
  await page.route("**/api/v1/invites/*", (route) =>
    route.fulfill({ status: 404, json: { code: "INVITE_NOT_FOUND" } }),
  );
  for (const code of [oldCode, newCode]) {
    await page.locator("[data-code]").fill(code);
    await page.locator('[data-go="code-ok"]').click();
    await expect(page).toHaveURL(/code-error$/);
  }
});
test("화면 공유 선택값과 공유 종료 상태가 통화 화면과 일치한다", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator(".sy-side [data-ctl=share]").click();
  await page.getByRole("radio", { name: "지도 메모" }).click();
  await page.getByRole("button", { name: "720p" }).click();
  await page.getByRole("button", { name: "30", exact: true }).click();
  await expect(page.getByRole("button", { name: "1080p" })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await page.getByRole("button", { name: "방송 시작" }).click();
  await expect(page.locator(".ph-t")).toContainText("지도 메모, 720p 30프레임");
  await page.getByRole("button", { name: "공유 종료" }).click();
  await expect(page.locator(".sy-head")).toBeVisible();
  await expect(page.locator(".sy-side [data-ctl=share]")).toHaveAttribute(
    "aria-pressed",
    "false",
  );
});
test("스테이지 발언 허용은 참여자 구분과 인원에 반영된다", async ({ page }) => {
  await page.goto("/");
  await page.locator('[data-room-id="7"] .sy-room').click();
  await page.getByRole("button", { name: "발언 요청", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "발언 요청 취소" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "발언 허용" }).click();
  await expect(page.locator(".x-tiles")).toContainText("Kenji");
  await expect(page.locator(".ph-t")).toContainText(
    "발언자 4명, 듣는 사람 4명",
  );
});
test("원문을 마우스로 확인하고 통화 마이크와 자막, 방 채팅을 독립적으로 유지한다", async ({
  page,
}) => {
  await page.goto("/");
  const line = page.locator(".sy-log [data-sender=alex]").last();
  const source = line.locator(".rev-source");
  await expect(source).toBeHidden();
  await line.hover();
  await expect(source).toBeVisible();
  await line.locator(".rev-original").click();
  await page.mouse.move(12, 12);
  await expect(source).toBeVisible();
  await page.keyboard.press("F8");
  await page.getByRole("button", { name: "음성방 채팅", exact: true }).click();
  const msg = page.locator(".rev-sidechat input");
  await msg.fill("방 전용 메시지");
  await msg.press("Enter");
  await page.locator(".sy-head [data-cc]").click();
  await expect(page.locator(".sy-log")).toBeHidden();
  await expect(page.locator(".side-scroll")).toContainText("방 전용 메시지");
  await channel(page, "일반");
  await expect(page.locator(".feed-scroll")).not.toContainText(
    "방 전용 메시지",
  );
  await page.locator(".sy-back").click();
  await expect(page.locator(".corner [data-ctl=mic]")).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await expect(page.locator(".sy-log")).toBeHidden();
});

test("언어를 유지하고 권한 재허용과 화면 이탈 시 테스트 트랙을 정리한다", async ({
  page,
}) => {
  await page.goto("/screens/consent");
  await expect(
    page.getByRole("checkbox", { name: /음성 사용 및 AI 통역 처리/ }),
  ).toContainText("방 용어집에 등록한 관련 용어와 뜻");
  const say = page.getByLabel("내가 말할 언어");
  const hear = page.getByLabel("통역을 들을 언어");
  await say.selectOption("ja");
  await hear.selectOption("en");
  const next = page.getByRole("button", { name: "다음" });
  await next.click();
  await expect(page.getByRole("alert")).toContainText(
    "음성 사용 및 AI 통역 처리",
  );
  await page
    .getByRole("checkbox", { name: /음성 사용 및 AI 통역 처리/ })
    .click();
  await next.click();
  await page.evaluate(() => {
    let blocked = true;
    navigator.mediaDevices.getUserMedia = async () => {
      if (blocked) {
        blocked = false;
        throw new DOMException("", "NotAllowedError");
      }
      const stream = new AudioContext().createMediaStreamDestination().stream;
      const track = stream.getAudioTracks()[0];
      const stop = track.stop.bind(track);
      track.stop = () => {
        stop();
        document.body.dataset.released = track.readyState;
      };
      document.body.dataset.released = "live";
      return stream;
    };
  });
  await page.getByRole("button", { name: "마이크 테스트" }).click();
  await expect(page).toHaveURL(/mic-denied$/);
  await expect(page.getByText("마이크 권한 설정 방법")).toBeVisible();
  await expect(page.locator(".gt-in")).not.toContainText(
    new URL(page.url()).host,
  );
  await page.getByRole("button", { name: "다시 테스트" }).click();
  await expect(page).toHaveURL(/device-check$/);
  await expect(page.locator("body")).toHaveAttribute("data-released", "ended");
  await page.getByRole("button", { name: "다시 테스트" }).click();
  await expect(page.getByRole("progressbar")).toBeVisible();
  await page.getByRole("button", { name: "뒤로" }).click();
  await expect(say).toHaveValue("ja");
  await expect(hear).toHaveValue("en");
  await expect(page.locator("body")).toHaveAttribute("data-released", "ended");
});
