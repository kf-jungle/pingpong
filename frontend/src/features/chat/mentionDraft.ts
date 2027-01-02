export type Mention = { start: number; end: number; userId: string };
export type Draft = { text: string; mentions: Mention[] };
export const emptyDraft: Draft = { text: "", mentions: [] };

export function editDraft(
  draft: Draft,
  start: number,
  end: number,
  insert: string,
): Draft {
  const delta = insert.length - (end - start);
  return {
    text: draft.text.slice(0, start) + insert + draft.text.slice(end),
    mentions: draft.mentions.flatMap((m) => {
      if (m.end <= start) return [m];
      if (m.start >= end)
        return [{ ...m, start: m.start + delta, end: m.end + delta }];
      // 이름을 직접 고치면 다른 사람에게 알림이 가지 않도록 일반 글자로 바꾼다.
      return [];
    }),
  };
}

// 같은 이름이 반복돼도 편집한 위치 앞뒤의 대상 ID를 유지한다.
export function updateDraft(draft: Draft, text: string, caret: number): Draft {
  const old = draft.text;
  let start = 0;
  let end = text.length;
  let oldEnd = old.length;
  while (end > caret && oldEnd > 0 && text[end - 1] === old[oldEnd - 1]) {
    end--;
    oldEnd--;
  }
  while (start < end && start < oldEnd && text[start] === old[start]) start++;
  return editDraft(draft, start, oldEnd, text.slice(start, end));
}

export function triggerAt(draft: Draft, caret: number) {
  const match = /[@#]([^\s@#<>]*)$/.exec(draft.text.slice(0, caret));
  if (!match || draft.mentions.some((m) => m.start === match.index))
    return null;
  return { start: match.index, end: caret, query: match[1] };
}

export function addMention(
  draft: Draft,
  range: { start: number; end: number },
  member: { userId: string; nickname: string },
) {
  const { start, end } = range;
  const before =
    start && !/[\s([{]$/.test(draft.text.slice(0, start)) ? " " : "";
  const after =
    end === draft.text.length || !/^[\s.,!?…)\]}]/.test(draft.text.slice(end))
      ? " "
      : "";
  const label = (member.userId.startsWith("#") ? "#" : "@") + member.nickname;
  const value = before + label + after;
  const next = editDraft(draft, start, end, value);
  const offset = start + before.length;
  next.mentions.push({
    start: offset,
    end: offset + label.length,
    userId: member.userId,
  });
  next.mentions.sort((a, b) => a.start - b.start);
  return { draft: next, caret: start + value.length };
}

export function messageBody(draft: Draft) {
  let from = 0;
  let value = "";
  for (const mention of draft.mentions) {
    value +=
      draft.text.slice(from, mention.start) +
      (mention.userId === "@everyone"
        ? "@everyone"
        : mention.userId.startsWith("#")
          ? "<" + mention.userId + ">"
          : "<@" + mention.userId + ">");
    from = mention.end;
  }
  return (value + draft.text.slice(from)).trim();
}

// 편집창에서는 닉네임을 보여 주되 전송 때 같은 사용자를 가리키도록 위치를 보존한다.
export function draftFromMessage(
  body: string,
  names: ReadonlyMap<string, string>,
): Draft {
  const mentions: Mention[] = [];
  let text = "",
    from = 0;
  for (const match of body.matchAll(/<([@#])([^<>\s]+)>/g)) {
    const userId = (match[1] === "#" ? "#" : "") + match[2];
    text += body.slice(from, match.index);
    const start = text.length;
    text +=
      match[1] + (names.get(userId) ?? (match[1] === "#" ? "채널" : "멤버"));
    mentions.push({ start, end: text.length, userId });
    from = match.index + match[0].length;
  }
  return { text: text + body.slice(from), mentions };
}
