import { afterEach, expect, test } from "vitest";
import {
  createParty,
  enterGuestRoom,
  initial,
  move,
  read,
  recruiting,
  send,
  setMix,
  update,
} from "./store";
import { byId, screens } from "./screens";
import { views } from "./views";
afterEach(() => update(initial, true));

test("기본 77개 화면과 66개 추가 상태는 각자 한 개의 뷰로 연결된다", () => {
  expect(screens.filter((s) => !s.state)).toHaveLength(77);
  expect(screens.filter((s) => s.state)).toHaveLength(66);
  expect(byId.size).toBe(143);
  expect(screens.every((screen) => Boolean(views[screen.id]))).toBe(true);
});
test("마지막 참여자가 임시방을 떠날 때 모집 글과 방 채팅도 정리한다", () => {
  const data = new FormData();
  data.set("room", "첫 판");
  data.set("capacity", "3");
  data.set("listing", "on");
  expect(createParty(data)).toBe("party-invite");
  const id = read().current!;
  const key = "voice/" + id;
  expect(read().rooms.filter(recruiting)).toHaveLength(3);
  send(key, "연습");
  const post = key + "/1";
  const replies = "thread/" + post;
  send(replies, "답글");
  update({
    drafts: { [replies]: "작성 중", [key + "0"]: "유지" },
    posts: { [post]: { edited: "수정" } },
    thread: { id: post, room: key, text: "연습", author: "나" },
  });
  move(4);
  expect(read().rooms.some((r) => r.id === id)).toBe(false);
  expect(read().messages[key]).toBeUndefined();
  expect(read().messages[replies]).toBeUndefined();
  expect(read().drafts[replies]).toBeUndefined();
  expect(read().drafts[key + "0"]).toBe("유지");
  expect(read().posts[post]).toBeUndefined();
  expect(read().thread).toBeNull();
  expect(read().rooms.filter(recruiting)).toHaveLength(2);
});
test("정원이 찬 방을 거절해도 이전 통화 상태를 유지한다", () => {
  const full = read().rooms.map((r) =>
    r.id === 5 ? { ...r, capacity: 3 } : r,
  );
  expect(move(5, full)).toBe("error-closed");
  expect(read().current).toBe(4);
  expect(move(5)).toBe("party-call");
  expect(read().rooms.filter(recruiting)).toHaveLength(1);
  expect(read().rooms.filter((r) => r.members.includes("me"))).toHaveLength(1);
});
test("게스트는 권한 없이 음소거로 입장하고, 팀원 음량은 서로 독립적이다", () => {
  move(null);
  update({ guest: true });
  expect(move(5)).toBe("guest-check");
  expect(read().current).toBeNull();
  expect(enterGuestRoom({ ...read(), termsAccepted: false })).toBe(
    "guest-check",
  );
  update({
    consent: { ...initial.consent, aiProcessing: true },
    micStatus: "denied",
  });
  expect(enterGuestRoom({ ...read(), termsAccepted: true })).toBe("party-call");
  expect(read().mic).toBe(false);
  expect(read().roomEntry?.consent.voiceEnrollment).toBe(false);
  expect(move(4)).toBe("guest-check");
  expect(read().current).toBe(5);
  expect(enterGuestRoom({ ...read(), termsAccepted: false })).toBe(
    "guest-check",
  );
  setMix("mia", { volume: 150 });
  setMix("mia", { translated: false });
  expect(read().mix.mia?.volume).toBe(150);
  expect(read().mix.ken).toBeUndefined();
});
