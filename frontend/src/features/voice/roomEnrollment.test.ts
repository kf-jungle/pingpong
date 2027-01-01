import { afterEach, beforeEach, expect, it, vi } from "vitest";
import disableContract from "../../../../contracts/voice/disable.request.json";
import entryContract from "../../../../contracts/voice/entry.response.json";
import grantContract from "../../../../contracts/voice/automatic.request.json";
import readyContract from "../../../../contracts/voice/automatic.response.json";
import { bindVoiceOwner, useReadySample, useSample } from "./sample";
import { useSession, setRoomConsent } from "../room/session";
import { collectRoomVoice, useRoomCall } from "../room/roomCall";
import { useRoomSession } from "../room/roomSession";
import {
  applyEntryVoice,
  startEnrollment,
  stopEnrollment,
  useEnrollment,
} from "./roomEnrollment";

vi.mock("../room/roomCall", async (load) => ({
  ...(await load<typeof import("../room/roomCall")>()),
  collectRoomVoice: vi.fn(),
}));

function enter(allowed = true) {
  const session = {
    roomId: "r_test",
    participantId: "p_one",
    roomToken: "room-test",
    livekitToken: "media",
  };
  const entry = {
    session,
    consent: {
      aiProcessing: allowed,
      voiceEnrollment: false,
      transcript: true,
    },
  };
  useSession.setState({ current: { ...session, entry } });
  return session;
}

const id = "vs_test";
const ticket = {
  voice_sample_id: id,
  upload_url:
    "https://bucket.s3.ap-northeast-2.amazonaws.com/voice-staging/vs_test",
  expires_at: "2099-06-01T11:00:00Z",
};
function status(state: "none" | "collecting" | "ready") {
  return {
    state,
    voice_sample_id: state === "none" ? null : id,
    voice_sample_consent: state !== "none",
    voice_clone_on: state === "ready",
    ai_processing_consent: true,
    transcript_consent: true,
    automatic: state !== "none",
  };
}
const response = (value: unknown, code = 200) =>
  new Response(JSON.stringify(value), { status: code });
const fetcher = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
const collect = vi.mocked(collectRoomVoice);
const clip = new Blob([new Uint8Array(96044)], { type: "audio/wav" });
const consent = () => useSession.getState().current?.entry?.consent;
const methods = () => fetcher.mock.calls.map(([, init]) => init.method);
const session = () => useSession.getState().current!.entry!.session!;
function pending<T>() {
  let finish!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    finish = r;
  });
  return { promise, finish };
}

beforeEach(() => {
  enter();
  useRoomCall.setState({
    call: {
      connection: "connected",
      micOn: true,
      interpretation: "ok",
      soundBlocked: false,
      speaking: [],
      volumes: {},
    },
  });
  collect.mockResolvedValue(clip);
  fetcher.mockImplementation(async (url, init) => {
    if (url === ticket.upload_url) return new Response(null, { status: 200 });
    if (init.method === "DELETE") return response(status("none"));
    if (init.method === "GET") return response(status("collecting"));
    if (url.endsWith("/automatic")) return response(ticket, 201);
    if (url.endsWith("/complete"))
      return response({ ...readyContract, voice_sample_id: id });
    throw new Error("예상하지 못한 요청");
  });
  vi.stubGlobal("fetch", fetcher);
});
afterEach(() => {
  useSession.setState({ current: null });
  useRoomSession.setState(useRoomSession.getInitialState(), true);
  useRoomCall.setState(useRoomCall.getInitialState(), true);
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

it("통역 미동의·마이크 꺼짐·세션 교체·퇴장 중에는 발급을 시작하지 않는다", async () => {
  const stale = session();
  await startEnrollment(enter(false));
  await applyEntryVoice(session(), new AbortController().signal);
  enter();
  await startEnrollment(stale);
  useRoomCall.setState({
    call: { ...useRoomCall.getState().call!, micOn: false },
  });
  await startEnrollment(session());
  await applyEntryVoice(session(), new AbortController().signal);
  useRoomCall.setState({
    call: { ...useRoomCall.getState().call!, micOn: true },
  });
  useRoomSession.setState({ removedByHost: true });
  await startEnrollment(session());
  expect(fetcher).not.toHaveBeenCalled();
  expect(collect).not.toHaveBeenCalled();
});

it("동의를 발급받고 한 번만 수집하며 내 방을 다시 확인한 뒤 음성만 직접 올린다", async () => {
  const grant = pending<Response>();
  fetcher.mockReturnValueOnce(grant.promise);
  const promise = startEnrollment(session());
  await startEnrollment(session());
  expect(useEnrollment.getState().phase).toBe("starting");
  expect(collect).not.toHaveBeenCalled();
  grant.finish(response(ticket, 201));
  collect.mockImplementationOnce(async (_, signal, progress) => {
    expect(signal.aborted).toBe(false);
    expect(consent()?.voiceEnrollment).toBe(true);
    progress(2.8);
    expect(useEnrollment.getState()).toMatchObject({
      seconds: 2.8,
      phase: "collecting",
    });
    return clip;
  });
  await promise;
  expect(collect).toHaveBeenCalledTimes(1);
  expect(methods()).toEqual(["POST", "GET", "PUT", "POST"]);
  const [begin, check, upload, ready] = fetcher.mock.calls;
  expect(begin[0]).toMatch(
    /\/rooms\/r_test\/participants\/me\/voice-sample\/automatic$/,
  );
  expect(JSON.parse(String(begin[1].body))).toEqual(grantContract);
  for (const request of [begin, check, ready]) {
    expect(request[1].credentials).toBe("omit");
    expect(request[1].headers).toMatchObject({
      Authorization: "Bearer room-test",
    });
  }
  expect(upload[0]).toBe(ticket.upload_url);
  expect(upload[1]).toMatchObject({
    body: clip,
    referrerPolicy: "no-referrer",
    credentials: "omit",
    redirect: "error",
  });
  expect(upload[1].headers).toEqual({
    "If-None-Match": "*",
    "Content-Type": "audio/wav",
  });
  expect(ready[0]).toMatch(/automatic\/vs_test\/complete$/);
  expect(useEnrollment.getState()).toMatchObject({
    issue: "",
    phase: "idle",
    seconds: 0,
  });
  const broadcast = vi.spyOn(Storage.prototype, "setItem");
  await stopEnrollment(session(), id);
  expect(broadcast).toHaveBeenCalledWith("pingpong.deletedVoice", id);
  expect(localStorage.getItem("pingpong.deletedVoice")).toBeNull();
  broadcast.mockRestore();
  expect(methods().at(-1)).toBe("DELETE");
  expect(consent()).toEqual({
    aiProcessing: true,
    voiceEnrollment: false,
    transcript: true,
  });
});

it("발급 중 취소는 뒤늦게 온 등록만 철회하고 마이크를 읽지 않는다", async () => {
  const grant = pending<Response>();
  fetcher.mockReturnValueOnce(grant.promise);
  const result = startEnrollment(session());
  await vi.waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1));
  await stopEnrollment(session());
  grant.finish(response(ticket, 201));
  await result;
  expect(collect).not.toHaveBeenCalled();
  expect(methods()).toEqual(["POST", "DELETE"]);
  expect(consent()?.voiceEnrollment).toBe(false);
});

it.each([
  "cancel",
  "room",
  "auth",
  "leave",
  "call",
  "consent",
  "kick",
  "other-tab",
])("수집 도중 %s이면 원음을 올리지 않고 비운다", async (reason) => {
  let signal: AbortSignal | undefined;
  collect.mockImplementationOnce(
    (_, cancel) =>
      new Promise((_, reject) => {
        signal = cancel;
        cancel.addEventListener("abort", () => reject(cancel.reason), {
          once: true,
        });
      }),
  );
  const result = startEnrollment(session());
  await vi.waitFor(() => expect(signal).toBeDefined());
  if (reason === "room") enter();
  if (reason === "auth")
    useRoomSession.setState({ authErrorCode: "ROOM_TOKEN_INVALID" });
  if (reason === "leave") useRoomSession.setState({ leaving: true });
  if (reason === "call") useRoomCall.setState({ call: null });
  if (reason === "kick") useRoomSession.setState({ removedByHost: true });
  if (reason === "cancel") await stopEnrollment(session());
  if (reason === "other-tab") {
    const notify = (newValue: string) =>
      window.dispatchEvent(
        new StorageEvent("storage", { key: "pingpong.deletedVoice", newValue }),
      );
    notify("vs_someone_else");
    expect(signal?.aborted).toBe(false);
    notify(id);
  }
  if (reason === "consent") setRoomConsent(session(), "voiceEnrollment", false);
  expect(signal?.aborted).toBe(true);
  await result;
  expect(methods()).toEqual(["POST", "DELETE"]);
  expect(useEnrollment.getState()).toMatchObject({
    phase: "idle",
    issue: "",
  });
  expect(consent()?.voiceEnrollment).toBe(false);
});

it("다른 탭에서 철회했으면 파일을 보내지 않는다", async () => {
  fetcher
    .mockResolvedValueOnce(response(ticket, 201))
    .mockResolvedValueOnce(response(status("none")));
  await startEnrollment(session());
  expect(methods()).toEqual(["POST", "GET", "DELETE"]);
  expect(consent()?.voiceEnrollment).toBe(false);
  expect(useEnrollment.getState().issue).toContain("기본 목소리");
});

it("발급 실패나 서명 주소 불일치에는 수집하지 않는다", async () => {
  for (const invalid of [
    response({}, 409),
    response(
      { ...ticket, upload_url: "https://example.org/voice-staging/vs_test" },
      201,
    ),
  ]) {
    fetcher.mockResolvedValueOnce(invalid);
    await startEnrollment(session());
    expect(useEnrollment.getState().issue).toContain("기본 목소리");
  }
  expect(collect).not.toHaveBeenCalled();
  expect(methods()).toEqual(["POST", "POST"]);
});

it("시간이 끝나면 기본음 안내를 띄우고 사용자가 원할 때만 재시도한다", async () => {
  // 취소한 등록 ID는 재사용할 수 없으며, 다시 동의하면 새 ID가 발급된다.
  fetcher.mockResolvedValueOnce(
    response(
      {
        ...ticket,
        voice_sample_id: "vs_first",
        upload_url: ticket.upload_url.replace(id, "vs_first"),
      },
      201,
    ),
  );
  collect.mockRejectedValueOnce(new DOMException("지연", "TimeoutError"));
  await startEnrollment(session());
  expect(methods()).toEqual(["POST", "DELETE"]);
  expect(useEnrollment.getState().issue).toContain("3초");
  await startEnrollment(session());
  expect(methods()).toEqual(["POST", "DELETE", "POST", "GET", "PUT", "POST"]);
  expect(useEnrollment.getState().issue).toBe("");
});

it("모델 준비 중 해제한 뒤 늦은 완료 응답이 와도 켜지지 않는다", async () => {
  const ready = pending<Response>();
  fetcher
    .mockResolvedValueOnce(response(ticket, 201))
    .mockResolvedValueOnce(response(status("collecting")))
    .mockResolvedValueOnce(new Response())
    .mockReturnValueOnce(ready.promise);
  const result = startEnrollment(session());
  await vi.waitFor(() => expect(fetcher).toHaveBeenCalledTimes(4));
  await stopEnrollment(session());
  expect(fetcher.mock.calls[3][1].signal?.aborted).toBe(true);
  ready.finish(response(status("ready")));
  await result;
  expect(methods()).toEqual(["POST", "GET", "PUT", "POST", "DELETE"]);
  expect(consent()?.voiceEnrollment).toBe(false);
});

it("철회 응답을 확인하지 못하면 성공으로 표시하지 않는다", async () => {
  fetcher.mockRejectedValueOnce(new Error("offline"));
  await stopEnrollment(session(), id);
  expect(useEnrollment.getState().issue).toContain("다시 꺼");
});

it.each([true, false])(
  "회원 등록 완료 후 응답이 유실되면 서버 상태와 취소 의사를 반영한다 (취소 %s)",
  async (cancel) => {
    bindVoiceOwner("u_1");
    try {
      const saved = { ...status("ready"), automatic: false };
      const completion = pending<Response>();
      fetcher
        .mockResolvedValueOnce(response(ticket, 201))
        .mockResolvedValueOnce(response(status("collecting")))
        .mockResolvedValueOnce(new Response())
        .mockReturnValueOnce(completion.promise)
        .mockResolvedValueOnce(response(saved));
      if (cancel)
        fetcher.mockResolvedValueOnce(
          response({ ...saved, voice_clone_on: false }),
        );
      fetcher.mockResolvedValueOnce(
        response({ user_id: "u_1", voice_sample_id: id }),
      );
      const result = startEnrollment(session(), "u_1");
      await vi.waitFor(() => expect(fetcher).toHaveBeenCalledTimes(4));
      if (cancel) await stopEnrollment(session());
      completion.finish(new Response(null, { status: 504 }));
      await result;
      if (cancel) {
        expect(fetcher.mock.calls[5]?.[1].method).toBe("PUT");
        expect(JSON.parse(String(fetcher.mock.calls[5][1].body))).toEqual({
          ...disableContract,
          voice_sample_id: id,
        });
        expect(useEnrollment.getState().issue).toContain("계정");
      } else {
        expect(useEnrollment.getState().issue).toBe("");
      }
      await vi.waitFor(() => expect(useReadySample.getState()).toBe(id));
      expect(consent()?.voiceEnrollment).toBe(true);
      expect(collect).toHaveBeenCalledTimes(1);
    } finally {
      bindVoiceOwner(null);
    }
  },
);

it("회원은 계정 저장에 동의한 뒤 완료하면 다음 방에서 쓸 목소리를 복원한다", async () => {
  bindVoiceOwner("u_1");
  try {
    fetcher
      .mockResolvedValueOnce(response(ticket, 201))
      .mockResolvedValueOnce(response(status("collecting")))
      .mockResolvedValueOnce(new Response(null, { status: 200 }))
      .mockResolvedValueOnce(
        response({ ...readyContract, automatic: false, voice_sample_id: id }),
      )
      .mockResolvedValueOnce(response({ user_id: "u_1", voice_sample_id: id }));
    await startEnrollment(session(), "u_1");
    await vi.waitFor(() => expect(useReadySample.getState()).toBe(id));
    expect(useSample.getState()).toBe(id);
    expect(sessionStorage.getItem("pingpong.voiceUpload")).toBeNull();
    expect(JSON.parse(String(fetcher.mock.calls[0][1].body))).toEqual({
      ...grantContract,
      save_to_account_id: "u_1",
    });
    expect(methods()).toEqual(["POST", "GET", "PUT", "POST", "GET"]);
    expect(useEnrollment.getState().issue).toBe("");
  } finally {
    bindVoiceOwner(null);
  }
});

it("입장 때 선택한 게스트는 마이크를 다시 켜도 한 번만 등록한다", async () => {
  const room = session();
  fetcher
    .mockResolvedValueOnce(response(entryContract))
    .mockResolvedValueOnce(response({ user_id: null, voice_sample_id: null }))
    .mockResolvedValueOnce(response(ticket, 201));
  await applyEntryVoice(room, new AbortController().signal);
  await applyEntryVoice(room, new AbortController().signal);
  expect(methods()).toEqual(["GET", "GET", "POST", "GET", "PUT", "POST"]);
  expect(fetcher.mock.calls[2][0]).toContain("/automatic?from_entry=true");
  expect(collect).toHaveBeenCalledTimes(1);
});

it("등록된 회원은 저장된 목소리를 선택하고 새로 수집하지 않는다", async () => {
  fetcher
    .mockResolvedValueOnce(
      response({ ...status("none"), auto_voice_pending: true }),
    )
    .mockResolvedValueOnce(
      response({ user_id: "u_a", auto_voice: true, voice_sample_id: id }),
    )
    .mockResolvedValueOnce(response({ ...status("ready"), automatic: false }));
  await applyEntryVoice(session(), new AbortController().signal);
  expect(methods()).toEqual(["GET", "GET", "PUT"]);
  expect(fetcher.mock.calls[2][0]).toContain("voice-sample?from_entry=true");
  expect(
    JSON.parse(String(fetcher.mock.calls[2][1].body)).voice_sample_id,
  ).toBe(id);
  expect(collect).not.toHaveBeenCalled();
});

it("입장 미동의, 계정 철회, 확인 도중 퇴장 시에는 수집하지 않는다", async () => {
  fetcher.mockResolvedValueOnce(response(status("none")));
  await applyEntryVoice(session(), new AbortController().signal);
  expect(methods()).toEqual(["GET"]);
  fetcher
    .mockResolvedValueOnce(
      response({ ...status("none"), auto_voice_pending: true }),
    )
    .mockResolvedValueOnce(
      response({ user_id: "u_a", auto_voice: false, voice_sample_id: id }),
    );
  await applyEntryVoice(enter(), new AbortController().signal);
  const profile = pending<Response>();
  fetcher
    .mockResolvedValueOnce(
      response({
        ...status("none"),
        auto_voice_pending: true,
        voice_sample_consent: true,
      }),
    )
    .mockReturnValueOnce(profile.promise);
  const applying = applyEntryVoice(enter(), new AbortController().signal);
  await vi.waitFor(() => expect(fetcher).toHaveBeenCalledTimes(5));
  enter();
  profile.finish(response({ user_id: null, voice_sample_id: null }));
  await applying;
  expect(methods()).toEqual(Array(5).fill("GET"));
  expect(collect).not.toHaveBeenCalled();
});
