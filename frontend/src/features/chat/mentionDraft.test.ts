import { expect, test } from "vitest";
import {
  addMention,
  draftFromMessage,
  emptyDraft,
  messageBody,
  triggerAt,
  updateDraft,
} from "./mentionDraft";

const member = { nickname: "하늘", userId: "u_a" };
test("커서에 멘션을 삽입하고 조사와 줄바꿈을 그대로 보낸다", () => {
  const first = { text: "오늘 @하 같이\n가요", mentions: [] };
  const range = triggerAt(first, 5)!;
  expect(range.query).toBe("하");
  const { draft, caret } = addMention(first, range, member);
  expect(draft.text).toBe("오늘 @하늘 같이\n가요");
  expect(triggerAt(draft, caret)).toBeNull();
  const next = updateDraft(draft, "오늘 @하늘님과 같이\n가요", caret + 2);
  expect(messageBody(next)).toBe("오늘 <@u_a>님과 같이\n가요");
});
test("동명이인도 선택한 ID와 위치를 유지한다", () => {
  const left = addMention(emptyDraft, { start: 0, end: 0 }, member);
  const right = addMention(
    left.draft,
    { start: left.caret, end: left.caret },
    { ...member, userId: "u_b" },
  );
  expect(messageBody(right.draft)).toBe("<@u_a> <@u_b>");
  expect(messageBody(updateDraft(right.draft, "@하늘 ", 0))).toBe("<@u_b>");
  expect(messageBody(updateDraft(right.draft, "@하늘 ", 4))).toBe("<@u_a>");
  expect(messageBody(updateDraft(right.draft, "🎮 @하늘 초대 @하늘 ", 3))).toBe(
    "🎮 @하늘 초대 <@u_b>",
  );
});
test("태그 앞에서 수정하거나 선택 범위에 새 멘션을 삽입한다", () => {
  const first = addMention(
    { text: "첫째, 둘째!", mentions: [] },
    { start: 4, end: 6 },
    member,
  );
  expect(messageBody(first.draft)).toBe("첫째, <@u_a>!");
  const next = addMention(
    first.draft,
    { start: 0, end: 2 },
    { nickname: "봄", userId: "u_b" },
  );
  expect(messageBody(next.draft)).toBe("<@u_b>, <@u_a>!");
  expect(messageBody(updateDraft(next.draft, "🎮 " + next.draft.text, 3))).toBe(
    "🎮 <@u_b>, <@u_a>!",
  );
});
test("직접 고친 이름과 붙여 넣은 표시 이름은 멘션으로 보내지 않는다", () => {
  const { draft } = addMention(emptyDraft, { start: 0, end: 0 }, member);
  expect(messageBody(updateDraft(draft, "@한늘 ", 2))).toBe("@한늘");
  expect(messageBody(updateDraft(emptyDraft, "@하늘", 3))).toBe("@하늘");
  expect(triggerAt({ text: "누구 @하늘 ", mentions: [] }, 7)).toBeNull();
});
test("멘션을 포함한 본문 길이는 요청에 쓰는 ID로 계산한다", () => {
  const text = "가".repeat(3994);
  const { draft } = addMention(
    { text, mentions: [] },
    { start: text.length, end: text.length },
    member,
  );
  expect(messageBody(draft).length).toBe(4001);
});

test("기존 멘션을 이름으로 편집하고 같은 이름의 대상과 탈퇴한 대상도 구분한다", () => {
  const original = "<@u_a> <@u_b> <@u_c>";
  const draft = draftFromMessage(
    original,
    new Map([
      ["u_a", "하늘"],
      ["u_b", "하늘"],
    ]),
  );
  expect(draft.text).toBe("@하늘 @하늘 @멤버");
  expect(messageBody(updateDraft(draft, "저녁 " + draft.text, 3))).toBe(
    "저녁 " + original,
  );
});

test("역할과 채널이 같은 이름이어도 서로 다른 ID로 저장·편집한다", () => {
  const names = new Map([
    ["&r_1", "공략"],
    ["#c_1", "공략"],
  ]);
  const value = "<@&r_1> <#c_1> @everyone";
  const draft = draftFromMessage(value, names);
  expect(draft.text).toBe("@공략 #공략 @everyone");
  expect(messageBody(draft)).toBe(value);
  expect(triggerAt({ text: "이동 #공", mentions: [] }, 5)?.query).toBe("공");
});
