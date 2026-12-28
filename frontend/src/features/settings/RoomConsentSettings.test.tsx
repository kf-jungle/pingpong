import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import {
  enterGuestRoom,
  enterInvitedRoom,
  initial,
  move,
  read,
  update,
} from "../../app/store";
import { emptyConsent } from "../onboarding/consent";
import { needsTranscriptConsent } from "../records/consent";
import { changeRoomConsent, useSession } from "../room/session";
import { RoomVoice } from "../voice/RoomVoice";
import { markReady, saveSample } from "../voice/sample";
import { RoomConsentSettings } from "./RoomConsentSettings";

function join() {
  const session = {
    roomId: "r_1",
    participantId: "p_1",
    roomToken: "test",
    livekitToken: "test",
  };
  const entry = {
    nickname: "손님",
    receiptId: undefined,
    speakLang: "ko",
    listenLang: "en",
    termsAccepted: true,
    session,
    consent: { ...emptyConsent, aiProcessing: true },
  } as const;
  useSession.setState({ current: { ...session, entry } });
  enterInvitedRoom(entry, {
    code: "012345",
    name: "초대",
    participants: 1,
    capacity: 2,
  });
  return session;
}

afterEach(() => {
  cleanup();
  update(initial, true);
  useSession.setState({ current: null });
  vi.unstubAllGlobals();
});

test("숫자 초대 통화는 실제 동의만 사용하고 세션이 없으면 기록을 차단한다", async () => {
  join();
  expect(read().roomEntry).toBeNull();
  expect(needsTranscriptConsent()).toBe(true);
  render(<RoomConsentSettings />);
  expect(screen.getByRole("switch").getAttribute("aria-checked")).toBe("false");
  act(() => useSession.setState({ current: null }));
  expect(screen.queryByRole("switch")).toBeNull();
  expect(needsTranscriptConsent()).toBe(true);
});

test("목소리 복제 저장 직후 기록 동의를 바꿔도 최신 복제 동의를 보내고 반대로도 보존한다", async () => {
  const session = join();
  const fetch = vi.fn(async (_path: string, init: RequestInit) =>
    Response.json(JSON.parse(String(init.body))),
  );
  vi.stubGlobal("fetch", fetch);
  render(<RoomConsentSettings />);
  const voice = changeRoomConsent(session, "voiceEnrollment", async () => true);
  fireEvent.click(screen.getByRole("switch"));
  await act(async () => {
    await voice;
  });
  await waitFor(() => expect(needsTranscriptConsent()).toBe(false));
  expect(JSON.parse(String(fetch.mock.calls[0][1].body))).toEqual({
    ai_processing: true,
    voice_sample: true,
    transcript: true,
  });
  await act(async () => {
    await changeRoomConsent(session, "voiceEnrollment", async (latest) => {
      expect(latest.transcript).toBe(true);
      return false;
    });
  });
  expect(useSession.getState().current?.entry?.consent).toMatchObject({
    voiceEnrollment: false,
    transcript: true,
  });
  expect(read().roomEntry).toBeNull();
});

test("입장 세션 교체 전의 늦은 응답이나 대기 중 요청이 새 동의를 바꾸지 않는다", async () => {
  const old = join();
  let resolve!: (value: boolean) => void;
  const response = new Promise<boolean>((done) => {
    resolve = done;
  });
  const first = changeRoomConsent(old, "voiceEnrollment", () => response);
  const save = vi.fn(async () => true);
  const second = changeRoomConsent(old, "transcript", save);
  await Promise.resolve();
  move(null);
  join();
  resolve(true);
  await expect(first).resolves.toBeNull();
  await expect(second).resolves.toBeNull();
  expect(save).not.toHaveBeenCalled();
  expect(useSession.getState().current?.entry?.consent).toMatchObject({
    voiceEnrollment: false,
    transcript: false,
  });
});

test("숫자 초대 후 시연으로 이동하면 시연 영수증만 바꾸고 실제 동의는 유지한다", async () => {
  join();
  const current = useSession.getState().current;
  move(null);
  update({ preview: 5, nickname: "시연" });
  const receiptId = crypto.randomUUID();
  enterGuestRoom({
    receiptId,
    termsAccepted: true,
    consent: { ...emptyConsent, aiProcessing: true },
  });
  const fetch = vi.fn().mockResolvedValue(
    Response.json({
      entry_id: receiptId,
      notice_version: "guest-v6",
      transcript: true,
    }),
  );
  vi.stubGlobal("fetch", fetch);
  render(<RoomConsentSettings />);
  fireEvent.click(screen.getByRole("switch"));
  await waitFor(() => expect(read().roomEntry?.consent.transcript).toBe(true));
  expect(fetch.mock.calls[0][0]).toBe(
    `/api/v1/guest-consents/${receiptId}/transcript`,
  );
  expect(useSession.getState().current).toBe(current);
  expect(current?.entry?.consent.transcript).toBe(false);
});

test.each([
  "응답 지연",
  "응답 유실",
  "다른 탭에서 샘플 삭제",
  "기록 동의 저장 거절",
])(
  "목소리 저장 직후 개인정보 설정으로 이동해 기록 동의를 변경한다 · %s",
  async (outcome) => {
    join();
    let release!: () => void;
    const response = new Promise<void>((resolve) => {
      release = resolve;
    });
    saveSample("vs_first");
    markReady("vs_first");
    let committed = false;
    let revoked = false;
    let body: unknown = null;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url, init) => {
        if (url.endsWith("/consents")) {
          body = JSON.parse(init.body);
          return outcome === "기록 동의 저장 거절"
            ? Response.json({ code: "SERVICE_UNAVAILABLE" }, { status: 503 })
            : Response.json(body);
        }
        if (init.method === "PUT")
          committed = JSON.parse(init.body).grant_voice_consent;
        // PUT 응답은 삭제 이전의 값이고, 이후 조회는 서버의 최신 값을 반환한다.
        const active = committed && !revoked;
        if (init.method === "PUT") {
          await response;
          init.signal.throwIfAborted();
          if (outcome === "응답 유실") throw new TypeError("offline");
        }
        return Response.json({
          voice_sample_id: active ? "vs_first" : null,
          voice_clone_on: active,
          voice_sample_consent: active,
          ai_processing_consent: true,
          transcript_consent: false,
          state: active ? "ready" : "none",
        });
      }),
    );
    try {
      const view = render(<RoomVoice ready={true} />);
      fireEvent.click(await screen.findByRole("switch", { name: /복제 켜기/ }));
      await waitFor(() => expect(committed).toBe(true));
      view.rerender(<RoomConsentSettings />);
      const toggle = screen.getByRole("switch", {
        name: "현재 방 대화 기록 동의",
      });
      if (outcome === "다른 탭에서 샘플 삭제") {
        revoked = true;
        act(() => {
          window.dispatchEvent(
            new StorageEvent("storage", {
              key: "pingpong.deletedVoice",
              newValue: "vs_first",
            }),
          );
        });
      }
      fireEvent.click(toggle);
      release();
      await waitFor(() => expect(body).not.toBeNull());
      await waitFor(() => expect(toggle.hasAttribute("disabled")).toBe(false));
      expect(body).toMatchObject({ voice_sample: !revoked, transcript: true });
      if (outcome === "기록 동의 저장 거절") {
        expect(toggle.getAttribute("aria-checked")).toBe("false");
        expect(screen.getByRole("alert").textContent).toContain(
          "동의를 저장하지 못했어요",
        );
        act(() => {
          join();
        });
        expect(screen.queryByRole("alert")).toBeNull();
      } else {
        expect(toggle.getAttribute("aria-checked")).toBe("true");
      }
    } finally {
      saveSample(null);
      release();
    }
  },
);

test("복제 동의 저장과 재확인이 모두 실패하면 이전 값을 보내지 않고 다음 요청에서 다시 확인한다", async () => {
  const session = join();
  const confirm = vi
    .fn()
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce(true);
  const change = changeRoomConsent(
    session,
    "voiceEnrollment",
    async () => {
      throw new Error("timeout");
    },
    confirm,
  );
  await expect(change).rejects.toThrow("timeout");
  const save = vi.fn(async () => true);
  await expect(changeRoomConsent(session, "transcript", save)).rejects.toThrow(
    "offline",
  );
  expect(save).not.toHaveBeenCalled();
  await changeRoomConsent(session, "transcript", save);
  expect(save).toHaveBeenCalledWith(
    expect.objectContaining({ voiceEnrollment: true }),
  );
  expect(confirm).toHaveBeenCalledTimes(2);
});
