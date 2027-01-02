import preview from "../../../../contracts/websocket/message.link-preview.json";
import joined from "../../../../contracts/websocket/member-joined.created.json";
import edited from "../../../../contracts/websocket/message.updated.json";
import deleted from "../../../../contracts/websocket/message.deleted.json";
import direct from "../../../../contracts/websocket/direct-message.created.json";
import group from "../../../../contracts/websocket/group-message.created.json";
import { afterEach, expect, test, vi } from "vitest";
import {
  recover,
  mergeMessages,
  parseCreated,
  parseChange,
  historyPage,
} from "./messageApi";

afterEach(() => vi.unstubAllGlobals());
function item(seq: string) {
  return {
    channel_id: "c",
    message_id: "m" + seq,
    channel_seq: seq,
    author: { user_id: "u", nickname: "친구" },
    text: "안녕",
    created_at: "2026-12-31T00:00:00Z",
  };
}
function page(ids: string[], next: string | null) {
  return Response.json({
    items: ids.map(item),
    next_before: null,
    next_after: next,
    through: "105",
  });
}
test("삭제로 순번에 공백이 생겨도 같은 상한으로 마지막 페이지까지 읽는다", async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(page(["4", "7"], "7"))
    .mockResolvedValueOnce(page(["101", "104"], null));
  vi.stubGlobal("fetch", fetch);
  const ids: string[] = [];
  await recover("c", "3", "105", new AbortController().signal, async (rows) => {
    ids.push(...rows.map((r) => r.seq));
  });
  expect(ids).toEqual(["4", "7", "101", "104"]);
  expect(fetch.mock.calls[1][0]).toContain("after=7&through=105");
});
test("멈춘 커서나 다른 채널의 글은 복구에 합치지 않는다", async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(page([], "2"))
    .mockResolvedValueOnce(page(["3"], null));
  vi.stubGlobal("fetch", fetch);
  const signal = new AbortController().signal;
  const receive = vi.fn();
  await expect(recover("c", "2", "105", signal, receive)).rejects.toThrow(
    "INVALID_CURSOR",
  );
  await expect(historyPage("other", {}, signal)).rejects.toThrow(
    "INVALID_RESPONSE",
  );
  expect(receive).not.toHaveBeenCalled();
});
test("REST 응답과 역순 소켓은 큰 순번도 정확히 정렬하고 한 번만 표시한다", () => {
  const row = (seq: string) =>
    parseCreated({ type: "message.created", data: { message: item(seq) } })!;
  const a = row("9007199254740992"),
    b = row("9007199254740993");
  expect(
    mergeMessages([b, a], [a, row("10"), row("9")]).map((m) => m.seq),
  ).toEqual(["9", "10", a.seq, b.seq]);
});

test("초대와 일반 메시지를 구분하고 초대 코드와 잘못된 초대는 버린다", () => {
  const invite = {
    invite_id: "inv",
    room_id: "room",
    room_name: "듀오",
    status: "ACTIVE",
    invite_code: "not-for-chat",
  };
  const parse = (fields: Record<string, unknown>) =>
    parseCreated({
      type: "message.created",
      data: { message: { ...item("1"), ...fields } },
    });
  const valid = { message_type: "ROOM_INVITE", room_invite: invite };
  expect(parse(valid)?.roomInvite).toEqual({
    inviteId: "inv",
    roomId: "room",
    roomName: "듀오",
    status: "ACTIVE",
  });
  expect(parse({ ...valid, message_type: "TEXT" })).toBeUndefined();
  expect(parse({ ...valid, room_invite: null })).toBeUndefined();
  expect(
    parse({ ...valid, room_invite: { ...invite, status: "INVALID" } }),
  ).toBeUndefined();
  expect(
    parse({ ...valid, room_invite: { ...invite, invite_id: "../x" } }),
  ).toBeUndefined();
});

test("서버가 DM으로 표시한 일반 글만 개인 대화로 분류한다", () => {
  expect(parseCreated(direct)?.direct).toBe(true);
  expect(parseCreated(direct)?.group).toBeUndefined();
  expect(parseCreated(group)).toMatchObject({
    direct: true,
    group: true,
    channelId: "group_41",
    nickname: "해솔",
  });
  expect(
    parseCreated({ type: direct.type, data: { message: direct.data.message } })
      ?.direct,
  ).toBeUndefined();
  expect(
    parseCreated({
      ...direct,
      data: { ...direct.data, channel_type: "unknown" },
    }),
  ).toBeUndefined();
});

test("누가 서버에 들어왔다는 글을 일반 글과 구분한다", () => {
  const m = parseCreated(joined);
  expect(m).toMatchObject({ joined: true, nickname: "외부" });
  expect(m?.direct).toBeUndefined();
  // 환영 문구를 쓰지 않은 서버는 본문이 비어 있다.
  const message = { ...joined.data.message, text: "" };
  expect(parseCreated({ ...joined, data: { message } })?.text).toBe("");
});
test("W13 수정 응답을 늦게 온 생성본과 이전 수정본이 덮어쓰지 않는다", () => {
  const m = parseChange(edited)?.updated;
  expect(m?.editedAt).toBeTruthy();
  if (!m) throw new Error("수정 이벤트 누락");
  const newer = { ...m, editedAt: "2027-01-02T00:00:00.000002Z", text: "최신" };
  expect(
    mergeMessages(
      [newer],
      [
        { ...m, editedAt: "2027-01-02T00:00:00.000001Z" },
        { ...m, editedAt: undefined },
      ],
    ),
  ).toEqual([newer]);
  expect(
    parseChange({ type: "message.updated", data: { message: item("1") } }),
  ).toBeUndefined();
});
test("W14에는 채널과 메시지 식별자가 필요하다", () => {
  expect(parseChange(deleted)).toEqual({ channelId: "c_41", id: "m_41" });
  expect(
    parseChange({ type: "message.deleted", data: { message_id: "m" } }),
  ).toBeUndefined();
});

test("카드가 먼저 와도 같은 버전의 원문이 덮어쓰지 않고, 본문을 수정하면 카드가 사라진다", () => {
  const card = parseChange(preview)?.updated;
  expect(card?.linkPreview?.title).toBe("Portal 2");
  expect(card?.editedAt).toBeUndefined();
  const created = parseCreated({
    type: "message.created",
    data: { message: { ...preview.data.message, link_preview: null } },
  });
  expect(mergeMessages([card!], [created!])[0].linkPreview).toEqual(
    card?.linkPreview,
  );
  const reacted = {
    ...created!,
    pinned: true,
    version: 2,
    reactions: [{ emoji: "👍" as const, count: 1, mine: true }],
  };
  for (const order of [
    [reacted, { ...card!, pinned: true }],
    [{ ...card!, pinned: true }, reacted],
  ]) {
    const [result] = mergeMessages([], order);
    expect(result.linkPreview).toEqual(card?.linkPreview);
    expect(result.reactions).toEqual(reacted.reactions);
    expect(result.pinned).toBe(true);
  }
  const changed = parseChange(edited)?.updated;
  expect(mergeMessages([changed!], [card!])[0]).toEqual(changed);
  expect(mergeMessages([card!], [changed!])[0]).toEqual(changed);
});
test("YouTube는 이전 응답에 카드가 있어도 원문 링크만 남긴다", () => {
  const text = "https://www.youtube.com/watch?v=abcdefghijk";
  const raw = {
    ...preview.data.message,
    text,
    link_preview: { ...preview.data.message.link_preview, url: text },
  };
  const parsed = parseCreated({
    type: "message.created",
    data: { message: raw },
  });
  expect(parsed?.text).toBe(text);
  expect(parsed?.linkPreview).toBeUndefined();
  expect(
    parseChange({ type: "message.updated", data: { message: raw } }),
  ).toBeUndefined();
});

test("미리보기 오류와 미검사 자료는 원문 표시를 막지 않는다", () => {
  const m = {
    ...item("5"),
    files: [{ file_id: "gif_clap", file_name: "박수.gif", status: "pending" }],
    link_preview: {
      ...preview.data.message.link_preview,
      url: "https://example.org/",
    },
  };
  const parsed = parseCreated({
    type: "message.created",
    data: { message: m },
  });
  expect(parsed?.text).toBe(m.text);
  expect(parsed?.media).toBeUndefined();
  expect(parsed?.linkPreview).toBeUndefined();
});

test("본문 수정과 반응이 역순으로 와도 최신 본문과 내 반응을 함께 보존한다", () => {
  const update = parseChange({
    ...edited,
    data: {
      message: { ...edited.data.message, reaction_version: 3, reactions: [] },
    },
  })?.updated;
  if (!update) throw new Error("수정 이벤트 누락");
  const older = {
    ...update,
    text: "이전",
    editedAt: undefined,
    version: 2,
    reactions: [{ emoji: "👍" as const, count: 1, mine: true }],
  };
  const later = {
    ...older,
    version: 3,
    reactions: [{ ...older.reactions[0], count: 2 }],
  };
  for (const events of [
    [later, update],
    [update, later],
  ]) {
    const [m] = mergeMessages([older], events);
    expect(m.text).toBe(update.text);
    expect(m.reactions).toEqual(later.reactions);
    expect(m.version).toBe(3);
  }
});
