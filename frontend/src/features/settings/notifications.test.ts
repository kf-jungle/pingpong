import joined from "../../../../contracts/websocket/member-joined.created.json";
import created from "../../../../contracts/websocket/message.created.json";
import mentioned from "../../../../contracts/websocket/mention.created.json";
import prefs from "../../../../contracts/account/notification-settings.response.json";
import recovery from "../../../../contracts/chat/recovery.response.json";
import { historyPage, parseCreated } from "../chat/messageApi";
import { afterEach, expect, test, vi } from "vitest";
import {
  settingsSchema,
  notice,
  recoveredNotice,
  preview,
} from "./notifications";
import { claim } from "./notificationStream";
const server = { server_id: "s", server_name: "서버" };
function settings() {
  return settingsSchema.parse({
    user_id: "me",
    mode: "ALL",
    mentions: true,
    allow_mentions_when_muted: false,
    targets: [server, { ...server, channel_id: "c", channel_name: "공지" }],
  });
}
const msg = {
  message_id: "m",
  channel_id: "c",
  author: { user_id: "other" },
  text: "글",
};
const normal = { type: "message.created", data: { message: msg } };
const mention = {
  type: "mention.created",
  data: { ...msg, from_user: msg.author },
};
afterEach(() => vi.unstubAllGlobals());
test("모두 기본값, 서버 무음, 채널 예외, 상속 복원과 개인 멘션 예외", () => {
  const p = settings();
  expect(notice(normal, p)?.allowed).toBe(true);
  p.targets[0].mode = "MUTE";
  expect(notice(normal, p)?.allowed).toBe(false);
  expect(notice(mention, p)?.allowed).toBe(false);
  p.targets[1].mode = "ALL";
  expect(notice(normal, p)?.allowed).toBe(true);
  p.targets[1].mode = null;
  p.allowMuted = true;
  expect(notice(mention, p)?.allowed).toBe(true);
  expect(notice(normal, p)?.allowed).toBe(false);
  p.mentions = false;
  expect(notice(mention, p)?.allowed).toBe(false);
});
test("본인 글, 잘못된 입력, 대상이 아닌 채널 제외", () => {
  const p = settings();
  expect(notice({}, p)).toBeUndefined();
  expect(notice(normal, { ...p, userId: "other" })).toBeUndefined();
  expect(notice(normal, { ...p, targets: [] })).toBeUndefined();
});
test("멘션만 모드에서는 정확한 토큰을 확인하고 중복을 제거한다", async () => {
  const p = settings();
  p.mode = "MENTIONS";
  const fromText = (text: string) =>
    notice({ ...normal, data: { message: { ...msg, text } } }, p);
  expect(fromText("<@me2>")?.allowed).toBe(false);
  const first = fromText("<@me>")!;
  expect(first.allowed).toBe(true);
  expect(await claim(first.key)).toBe(true);
  expect(await claim(notice(mention, p)!.key)).toBe(false);
});

test("서버 계약의 메시지, 멘션과 복구 응답은 같은 알림으로 처리한다", async () => {
  const p = settingsSchema.parse(prefs);
  const target = p.targets.find(
    (t) => t.channelId === created.data.message.channel_id,
  )!;
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(recovery)));
  const page = await historyPage(
    target.channelId!,
    { after: "0", through: target.latestSeq! },
    new AbortController().signal,
  );
  expect(page.through).toBe(target.latestSeq);
  expect(page.items).toEqual([parseCreated(created)]);
  const n = notice(mentioned, p);
  expect(n).toMatchObject({ allowed: true, mention: true });
  expect(notice(created, p)).toEqual(n);
  expect(recoveredNotice(p, page.items[0])).toEqual(n);
});

test("서버와 채널, 보낸 사람, 본문을 표시하고 멘션의 내부 ID는 숨긴다", () => {
  const p = settings(),
    target = p.targets[1];
  const value = notice(
    {
      type: "message.created",
      data: {
        message: {
          ...msg,
          author: { ...msg.author, nickname: "봄" },
          text: "오늘 <@me>\n<@friend> 같이 가요?",
        },
      },
    },
    p,
  )!;
  expect(
    preview(value, target, (id) => (id === "me" ? "겨울" : undefined)),
  ).toEqual({
    title: "봄 · 서버 #공지",
    body: "오늘 @겨울 @멤버 같이 가요?",
  });
  const long = preview(
    { ...value, text: "🎮".repeat(110) },
    target,
    () => undefined,
  );
  expect(long.body).toBe("🎮".repeat(99) + "…");
});
test("본문 없는 이전 멘션 이벤트도 즉시 한 번 표시한다", async () => {
  const p = settings();
  const first = notice(
    {
      type: "mention.created",
      data: {
        message_id: "old",
        channel_id: "c",
        from_user: { user_id: "u", nickname: "봄" },
      },
    },
    p,
  )!;
  expect(preview(first, p.targets[1], () => undefined)).toEqual({
    title: "봄 · 서버 #공지",
    body: "나를 멘션했어요.",
  });
  expect(await claim(first.key)).toBe(true);
  const next = notice(
    {
      type: "message.created",
      data: { message: { ...msg, message_id: "old", text: "<@me>" } },
    },
    p,
  )!;
  expect(await claim(next.key)).toBe(false);
});

test("대화별 알림 끄기를 읽고 이 값이 없는 이전 서버의 응답도 받는다", () => {
  expect(settings().mutedDms).toEqual([]);
  expect(
    settingsSchema.parse({ ...prefs, muted_dms: ["group_41"] }).mutedDms,
  ).toEqual(["group_41"]);
});

test("누가 서버에 들어왔다는 글은 멘션이 있어도 알리지 않는다", () => {
  const p = settings();
  const message = { ...joined.data.message, channel_id: "c", text: "<@me>" };
  const event = { ...joined, data: { message } };
  expect(notice(event, p)).toBeUndefined();
  expect(recoveredNotice(p, parseCreated(event)!)).toBeUndefined();
  expect(
    notice(
      { ...event, data: { message: { ...message, message_type: "TEXT" } } },
      p,
    )?.allowed,
  ).toBe(true);
});

test("무음 예외는 서버별 개인·역할·전체 중 선택한 멘션만 통과시키고 코드는 제외한다", () => {
  const p = settings();
  p.mode = "MUTE";
  p.allowMuted = true;
  const check = (text: string, role = false) =>
    notice(
      { ...normal, data: { message: { ...msg, text, role_mention: role } } },
      p,
    )?.allowed;
  for (let mask = 0; mask <= 7; mask++) {
    p.targets[0].mentionMask = mask;
    expect(check("<@me>")).toBe(!!(mask & 1));
    expect(check("<@&r_1>", true)).toBe(!!(mask & 2));
    expect(check("@everyone")).toBe(!!(mask & 4));
    expect(check("@everyone <@me> <@&r_1>", true)).toBe(mask !== 0);
    expect(check("`<@me>` ```@everyone```")).toBe(false);
  }
  p.allowMuted = false;
  expect(check("@everyone")).toBe(false);
});
