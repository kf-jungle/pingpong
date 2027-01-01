import { expect, test } from "@playwright/test";
import member from "../../contracts/account/me.response.json" with { type: "json" };
import server from "../../contracts/server/detail.response.json" with { type: "json" };
import servers from "../../contracts/server/list.response.json" with { type: "json" };
import active from "../../contracts/server/voice-active.response.json" with { type: "json" };
import previous from "../../contracts/room/current.response.json" with { type: "json" };
import resumed from "../../contracts/room/resume.response.json" with { type: "json" };

test("새로고침한 음성 채널에서 새 입장 없이 기존 참여를 복구한다", async ({
  page,
}, testInfo) => {
  let newEntries = 0;
  await page.route("**/api/v1/me", (route) => route.fulfill({ json: member }));
  await page.route("**/api/v1/servers", (route) =>
    route.fulfill({ json: servers }),
  );
  await page.route("**/api/v1/servers/s_1", (route) =>
    route.fulfill({
      json: {
        ...server,
        channels: [active],
      },
    }),
  );
  await page.route("**/api/v1/room-sessions/current", (route) =>
    route.fulfill({
      json: { ...previous, state: "ready", room_id: active.voice_room.room_id },
    }),
  );
  await page.route("**/api/v1/channels/c_2/join", (route) => {
    newEntries++;
    return route.fulfill({ status: 403, json: { code: "FORBIDDEN" } });
  });
  await page.route("**/api/v1/room-sessions/resume", (route) =>
    route.fulfill({ json: { ...resumed, room_id: active.voice_room.room_id } }),
  );
  await page.goto("/screens/channel-voice?server_id=s_1&channel_id=c_2");
  await page.reload();
  const recover = page.getByRole("button", { name: "기존 방으로 돌아가기" });
  await expect(recover).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("voice-recovery.png") });
  const request = page.waitForRequest("**/api/v1/room-sessions/resume");
  await recover.click();
  expect((await request).postDataJSON()).toMatchObject({
    expected_participant_id: previous.participant_id,
    expected_session_version: previous.session_version,
    confirm_transfer: false,
  });
  await expect(page).toHaveURL(/\/rooms\/current$/);
  expect(newEntries).toBe(0);
});

test("동의한 계정으로만 저장하고 토큰 만료 후 같은 채널에서 직접 재입장한다", async ({
  page,
}) => {
  await page.routeWebSocket("**/ws/rooms/*", (socket) => {
    socket.onMessage(
      () => void socket.close({ code: 4401, reason: "ROOM_TOKEN_INVALID" }),
    );
  });
  let agreed = false;
  const saves: unknown[] = [];
  let entries = 0;
  await page.route("**/api/v1/me", (route) => {
    if (route.request().method() === "PATCH") {
      saves.push(route.request().postDataJSON());
      agreed = true;
    }
    return route.fulfill({ json: { ...member, ai_processing: agreed } });
  });
  await page.route("**/api/v1/servers", (route) =>
    route.fulfill({ json: servers }),
  );
  await page.route("**/api/v1/servers/s_1", (route) =>
    route.fulfill({ json: { ...server, channels: [active] } }),
  );
  await page.route("**/api/v1/room-sessions/current", (route) =>
    route.fulfill({ json: { state: "none" } }),
  );
  await page.route("**/api/v1/channels/c_2/join", (route) => {
    entries++;
    return route.fulfill({
      status: 201,
      json: { ...resumed, room_id: active.voice_room.room_id },
    });
  });
  await page.route("**/api/v1/rooms/r_1", (route) =>
    route.fulfill({ status: 401, json: { code: "ROOM_TOKEN_INVALID" } }),
  );
  await page.goto("/screens/channel-voice?server_id=s_1&channel_id=c_2");
  const enter = page.getByRole("button", { name: "음성방 입장", exact: true });
  await enter.click();
  await expect(page.getByText(/최대 30분.*OpenAI/)).toBeVisible();
  await page.getByRole("button", { name: "동의하고 입장" }).click();
  await expect(page.getByText(/이전 연결이 만료됐어요/)).toBeVisible();
  expect(saves).toEqual([
    expect.objectContaining({
      expected_user_id: member.user_id,
      ai_processing: true,
    }),
  ]);
  expect(entries).toBe(1);
  await enter.click();
  await expect.poll(() => entries).toBe(2);
  expect(saves).toHaveLength(1);
});
