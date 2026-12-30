import { applyFrame, speechFrame, type Caption } from "./speech";
import type { RemoteParticipant } from "livekit-client";
export function receiveSpeech(
  bytes: Uint8Array,
  sender: Pick<RemoteParticipant, "isAgent"> | undefined,
  topic?: string,
) {
  if (!sender?.isAgent || topic !== "speech.v1" || bytes.length > 15000) return;
  try {
    const result = speechFrame.safeParse(
      JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)),
    );
    if (result.success) return result.data;
  } catch {
    return;
  }
}
export function captionBuffer() {
  let rows: Caption[] = [];
  const expires = new Map<Caption, number>();
  return {
    clear() {
      rows = [];
      expires.clear();
    },
    read(now: number) {
      rows = rows.filter((row) => (expires.get(row) ?? 0) > now);
      for (const row of expires.keys())
        if (!rows.includes(row)) expires.delete(row);
      return rows;
    },
    add(frame: Parameters<typeof applyFrame>[1], now: number) {
      rows = applyFrame(this.read(now), frame).slice(-3);
      for (const row of rows)
        if (!expires.has(row)) expires.set(row, now + 4500);
    },
  };
}

type Person = { participantId: string; nickname?: string; avatarUrl?: string };

// 앞 네 칸은 기존 데스크톱의 자막 형식으로 유지한다.
function line(person: Person, source = "", translation = "") {
  return [
    person.nickname || "참여자",
    source,
    translation,
    person.avatarUrl ?? "",
    person.participantId,
  ];
}

export function speakerLines(ids: string[], people: Person[]) {
  return ids.flatMap((id) => {
    const person = people.find((p) => p.participantId === id);
    return person ? [line(person)] : [];
  });
}

export function captionLines(rows: Caption[], people: Person[]) {
  return rows.flatMap((row) => {
    const person = people.find((p) => p.participantId === row.participantId);
    return person?.nickname ? [line(person, row.source, row.translation)] : [];
  });
}
