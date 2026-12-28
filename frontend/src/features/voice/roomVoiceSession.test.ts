import { afterEach, beforeEach, it, expect, vi } from "vitest";
import { useDemo } from "../../app/store";
import { changeRoomConsent, useSession } from "../room/session";
import { readOrChangeVoice, clearBoundConsent } from "./roomVoiceSession";

function enterRoom() {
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
  useSession.setState({ current: { ...session, entry } });
  return session;
}

function consent() {
  return useSession.getState().current?.entry?.consent;
}

function bindSample(id: string) {
  const session = useSession.getState().current!.entry!.session!;
  return readOrChangeVoice(session, async () => ({ id, voiceConsent: true }));
}

beforeEach(() => {
  enterRoom();
});
afterEach(() => {
  useSession.setState({ current: null });
});

it("미연결 녹음과 이전 입장 응답은 방의 목소리 동의를 바꾸지 않는다", async () => {
  const old = useSession.getState().current!.entry!.session!;
  let finish!: () => void;
  const pending = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const late = readOrChangeVoice(old, async () => {
    await pending;
    return { id: null, voiceConsent: false };
  });
  await Promise.resolve();
  enterRoom();
  await bindSample("vs_b");
  clearBoundConsent("vs_a");
  finish();
  await expect(late).rejects.toMatchObject({ name: "AbortError" });
  expect(consent()?.voiceEnrollment).toBe(true);
  clearBoundConsent("vs_b");
  await vi.waitFor(() =>
    expect(consent()).toEqual({
      voiceEnrollment: false,
      transcript: true,
      aiProcessing: true,
    }),
  );
});

it("다른 탭의 연결 샘플 삭제는 이 탭의 새 임시 샘플을 보존한다", async () => {
  const { saveSample, useSample } = await import("./sample");
  await bindSample("vs_bound");
  saveSample("vs_new");
  window.dispatchEvent(
    new StorageEvent("storage", {
      key: "pingpong.deletedVoice",
      newValue: "vs_bound",
    }),
  );
  await vi.waitFor(() => expect(consent()?.voiceEnrollment).toBe(false));
  expect(useSample.getState()).toBe("vs_new");
  saveSample(null);
});

it("삭제 전 조회 응답과 재확인 결과로 동의를 되살리지 않는다", async () => {
  const session = useSession.getState().current!.entry!.session!;
  await bindSample("vs_old");
  const stale = { id: "vs_old", voiceConsent: true };
  const pending = readOrChangeVoice(session, async () => {
    clearBoundConsent("vs_old");
    return stale;
  });
  await expect(pending).rejects.toMatchObject({ name: "AbortError" });
  expect(consent()?.voiceEnrollment).toBe(false);

  const recheck = vi.fn().mockResolvedValueOnce(stale).mockResolvedValueOnce({
    id: null,
    voiceConsent: false,
  });
  const lost = readOrChangeVoice(
    session,
    async () => {
      throw new Error("offline");
    },
    recheck,
  );
  await expect(lost).rejects.toThrow("offline");
  const save = vi.fn(async () => false);
  await expect(
    changeRoomConsent(session, "transcript", save),
  ).rejects.toMatchObject({
    name: "AbortError",
  });
  expect(save).not.toHaveBeenCalled();
  await changeRoomConsent(session, "transcript", save);
  expect(save).toHaveBeenCalledWith(
    expect.objectContaining({ voiceEnrollment: false }),
  );
});

it("교체 중 이전 샘플을 삭제하면 새 샘플에 대한 동의는 유지한다", async () => {
  const session = useSession.getState().current!.entry!.session!;
  await bindSample("vs_old");
  const recheck = vi.fn();
  await readOrChangeVoice(
    session,
    async () => {
      clearBoundConsent("vs_old");
      return { id: "vs_new", voiceConsent: true };
    },
    recheck,
  );
  expect(recheck).not.toHaveBeenCalled();
  expect(consent()?.voiceEnrollment).toBe(true);
  await changeRoomConsent(session, "transcript", async () => {
    clearBoundConsent("vs_new");
    return false;
  });
  expect(consent()).toMatchObject({
    voiceEnrollment: false,
    transcript: false,
  });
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
    await bindSample("vs_live");
    saveSample("vs_live");
    markReady("vs_live");
    await vi.advanceTimersByTimeAsync(3600000);
    expect(useReadySample.getState()).toBe("vs_live");
    await vi.advanceTimersByTimeAsync(60000);
    expect(useSample.getState()).toBe("vs_live");
    await vi.advanceTimersByTimeAsync(60000);
    expect(useSample.getState()).toBeNull();
    expect(consent()?.voiceEnrollment).toBe(true);
  } finally {
    saveSample(null);
    vi.unstubAllGlobals();
    vi.useRealTimers();
  }
});

it("삭제가 확인되지 않은 404는 이 탭의 임시 ID만 지운다", async () => {
  const { saveSample, forgetSample, useSample } = await import("./sample");
  await bindSample("vs_missing");
  saveSample("vs_missing");
  const write = vi.spyOn(Storage.prototype, "setItem");
  try {
    forgetSample("vs_missing", "not_found");
    expect(useSample.getState()).toBeNull();
    expect(consent()?.voiceEnrollment).toBe(true);
    expect(write).not.toHaveBeenCalledWith(
      "pingpong.deletedVoice",
      "vs_missing",
    );
  } finally {
    write.mockRestore();
  }
});

it("실제 파티방의 샘플 동의를 바꿔도 기록 동의와 별개 시연 방은 그대로 유지한다", async () => {
  const demo = useDemo.getState().roomEntry;
  await bindSample("live-id");
  expect(consent()).toEqual({
    aiProcessing: true,
    voiceEnrollment: true,
    transcript: true,
  });
  clearBoundConsent("live-id");
  await vi.waitFor(() =>
    expect(consent()).toEqual({
      aiProcessing: true,
      voiceEnrollment: false,
      transcript: true,
    }),
  );
  expect(useDemo.getState().roomEntry).toBe(demo);
});

it("퇴장 후 이전 설정 화면에서 시작한 요청은 보내지 않는다", async () => {
  const session = useSession.getState().current!.entry!.session!;
  useSession.setState({ current: null });
  const request = vi.fn(async () => ({ id: "vs_old", voiceConsent: true }));
  await expect(readOrChangeVoice(session, request)).rejects.toMatchObject({
    name: "AbortError",
  });
  expect(request).not.toHaveBeenCalled();
});
