import { it, expect, vi } from "vitest";
import { syncConsent, clearBoundConsent } from "./roomVoiceSession";
const sessionState = vi.hoisted(() => ({
  roomEntry: {
    session: { roomId: "room", roomToken: "token" },
    consent: { voiceEnrollment: true, aiProcessing: true, transcript: true },
  },
}));
vi.mock("../../app/store", () => ({
  useDemo: {
    getState: () => sessionState,
    setState: (change: (s: typeof sessionState) => typeof sessionState) =>
      Object.assign(sessionState, change(sessionState)),
  },
}));

it("미연결 녹음과 이전 입장 응답은 방의 목소리 동의를 바꾸지 않는다", () => {
  syncConsent("token", { id: "vs_b", voiceConsent: true });
  clearBoundConsent("vs_a");
  syncConsent("old", { id: null, voiceConsent: false });
  expect(sessionState.roomEntry.consent.voiceEnrollment).toBe(true);
  clearBoundConsent("vs_b");
  expect(sessionState.roomEntry.consent).toEqual({
    voiceEnrollment: false,
    transcript: true,
    aiProcessing: true,
  });
});
