import { it, expect, vi } from "vitest";
import {
  readOrChangeVoice,
  syncConsent,
  clearBoundConsent,
} from "./roomVoiceSession";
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

it("다른 탭의 연결 샘플 삭제는 이 탭의 새 임시 샘플을 보존한다", async () => {
  const { saveSample, useSample } = await import("./sample");
  syncConsent("token", { id: "vs_bound", voiceConsent: true });
  saveSample("vs_new");
  window.dispatchEvent(
    new StorageEvent("storage", {
      key: "pingpong.deletedVoice",
      newValue: "vs_bound",
    }),
  );
  expect(sessionState.roomEntry.consent.voiceEnrollment).toBe(false);
  expect(useSample.getState()).toBe("vs_new");
  saveSample(null);
});

it("통화 중에는 1시간이 지나도 샘플을 유지하고 서버 만료를 동의 철회로 기록하지 않는다", async () => {
  const { saveSample, useSample, markReady, useReadySample } =
    await import("./sample");
  vi.useFakeTimers();
  const fetch = vi
    .fn()
    .mockResolvedValueOnce({ status: 204 })
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce({ status: 422 });
  vi.stubGlobal("fetch", fetch);
  try {
    sessionState.roomEntry.consent.voiceEnrollment = true;
    syncConsent("token", { id: "vs_live", voiceConsent: true });
    saveSample("vs_live");
    markReady("vs_live");
    await vi.advanceTimersByTimeAsync(3600000);
    expect(useReadySample.getState()).toBe("vs_live");
    await vi.advanceTimersByTimeAsync(60000);
    expect(useSample.getState()).toBe("vs_live");
    await vi.advanceTimersByTimeAsync(60000);
    expect(useSample.getState()).toBeNull();
    expect(sessionState.roomEntry.consent.voiceEnrollment).toBe(true);
  } finally {
    saveSample(null);
    vi.unstubAllGlobals();
    vi.useRealTimers();
  }
});

it("삭제가 확인되지 않은 404는 이 탭의 임시 ID만 지운다", async () => {
  const { saveSample, forgetSample, useSample } = await import("./sample");
  syncConsent("token", { id: "vs_missing", voiceConsent: true });
  saveSample("vs_missing");
  const write = vi.spyOn(Storage.prototype, "setItem");
  try {
    forgetSample("vs_missing", "not_found");
    expect(useSample.getState()).toBeNull();
    expect(sessionState.roomEntry.consent.voiceEnrollment).toBe(true);
    expect(write).not.toHaveBeenCalledWith(
      "pingpong.deletedVoice",
      "vs_missing",
    );
  } finally {
    write.mockRestore();
  }
});

it("실제 파티방의 샘플 동의를 바꿔도 기록 동의와 별개 시연 방은 그대로 유지한다", async () => {
  const { useSession } = await import("../room/session");
  const session = {
    roomId: "r_live",
    participantId: "p_live",
    roomToken: "live",
    livekitToken: "media",
  };
  const entry = {
    session,
    receiptId: undefined,
    termsAccepted: true as const,
    nickname: "참여자",
    speakLang: "ko" as const,
    listenLang: "en" as const,
    consent: { aiProcessing: true, voiceEnrollment: false, transcript: true },
  };
  const demo = sessionState.roomEntry;
  try {
    useSession.setState({ current: { ...session, entry } });
    await readOrChangeVoice("live", async () => ({
      id: "live-id",
      voiceConsent: true,
    }));
    expect(useSession.getState().current?.entry?.consent).toEqual({
      ...entry.consent,
      voiceEnrollment: true,
    });
    clearBoundConsent("live-id");
    await vi.waitFor(() =>
      expect(
        useSession.getState().current?.entry?.consent.voiceEnrollment,
      ).toBe(false),
    );
    expect(useSession.getState().current?.entry?.consent).toEqual(
      entry.consent,
    );
    expect(sessionState.roomEntry).toBe(demo);
  } finally {
    useSession.setState({ current: null });
  }
});
