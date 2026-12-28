import { read, update, people, type ParticipantId } from "../../app/store";
import type { ScreenId } from "../../app/screens";
import { callConsentEntry } from "../room/session";

export function needsTranscriptConsent() {
  const { invitedCall, roomEntry } = read();
  return (
    !!(invitedCall || roomEntry) && !callConsentEntry()?.consent.transcript
  );
}

export function requestConsent() {
  const state = read();
  const participants =
    state.rooms.find((r) => r.id === state.current)?.members ?? [];
  update({
    record: participants.length ? "waiting" : "off",
    pendingConsent: "rec-wait",
    approvals: [],
    recordMembers: participants,
  });
}
export function stopRecording() {
  update({
    record: "off",
    pendingConsent: "rec-wait",
    approvals: [],
    recordMembers: [],
  });
}
export function addListener() {
  const s = read();
  const participants = s.recordMembers.length
    ? s.recordMembers
    : (s.rooms.find((r) => r.id === s.current)?.members ?? []);
  const next = (
    ["haru", "alex", "ken", "zoe", "min", "seo", "mia"] as const
  ).find((p) => !participants.includes(p));
  if (!next) return false;
  update({
    record: "waiting",
    pendingConsent: "rec-join",
    recordMembers: [...participants, next],
    approvals: s.record === "live" ? participants : s.approvals,
  });
  return true;
}
export function grantConsent(key: string): ScreenId {
  if (needsTranscriptConsent()) {
    stopRecording();
    return "set-privacy";
  }
  const state = read();
  const participant = state.recordMembers.find((id) => id === key);
  if (
    !participant ||
    !Object.hasOwn(people, participant) ||
    state.record !== "waiting"
  )
    return "rec-start";
  const approvals: ParticipantId[] = [
    ...new Set([...state.approvals, participant]),
  ];
  const pending = state.recordMembers.filter((id) => !approvals.includes(id));
  if (!pending.length) {
    update({ record: "live", approvals });
    return "rec-live";
  }
  const step =
    state.pendingConsent === "rec-join"
      ? "rec-join"
      : pending.length === 1 && pending[0] === "alex"
        ? "rec-alex"
        : pending.length === 1 && pending[0] === "me"
          ? "rec-me"
          : "rec-wait";
  update({ approvals, pendingConsent: step });
  return step;
}
