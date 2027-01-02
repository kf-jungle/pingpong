import { afterEach, expect, test, vi } from "vitest";
import authenticated from "../../../../contracts/websocket/auth.ok.json";
import joined from "../../../../contracts/websocket/participant.joined.json";
import callRequest from "../../../../contracts/room/call-state.request.json";
import callResponse from "../../../../contracts/room/call-state.response.json";
import detail from "../../../../contracts/room/detail.response.json";
import settingsRequest from "../../../../contracts/room/settings.request.json";
import settingsResponse from "../../../../contracts/room/settings.response.json";
import { useAudio } from "../call/audioSettings";
import { createLiveCall, type CallState } from "../call/liveCall";
import {
  joinRoomCall,
  wakeRoomAgent,
  leaveRoomCall,
  setOriginalAudio,
  setRoomInterpretationVolume,
  setRoomOriginalVolume,
  startRoomShare,
  useRoomCall,
} from "./roomCall";
import {
  connectRoomSession,
  disconnectRoomSession,
  refreshRoomSession,
  scaleRoomParticipantVolume,
  setRoomParticipantMuted,
  setRoomParticipantVolume,
  useRoomSession,
} from "./roomSession";
import {
  saveRoomSettings,
  setRoomInterpretationEnabled,
  useRoomSettings,
} from "./roomSettings";
import { savedLanguages } from "./savedLanguages";
import type { WebSocketLike } from "./roomSocket";
import { useSession } from "./session";

vi.mock("../call/liveCall", () => ({ createLiveCall: vi.fn() }));

afterEach(() => {
  leaveRoomCall();
  disconnectRoomSession();
  useSession.setState({ current: null });
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  localStorage.clear();
});

async function startCall(resumedToken?: string, join = vi.fn()) {
  vi.useFakeTimers();
  const session = {
    roomId: "r_7",
    participantId: "p_1",
    roomToken: "test",
    livekitToken: "test",
  };
  useSession.setState({ current: session });
  const socket: WebSocketLike = {
    readyState: 1,
    send: vi.fn(),
    close: vi.fn(),
    onopen: null,
    onmessage: null,
    onclose: null,
    onerror: null,
  };
  const get = vi.fn().mockResolvedValueOnce(
    Response.json({
      ...detail,
      participants: detail.participants.slice(0, 1),
    }),
  );
  // 서버처럼 보낸 항목만 바꾸고 설정 전체를 돌려준다.
  let saved = { ...detail.my_settings };
  const patch = vi.fn(async (body: object) => {
    saved = { ...saved, ...body };
    return Response.json(saved);
  });
  vi.stubGlobal("fetch", (_url: string, init: RequestInit) =>
    init.method === "GET"
      ? get(init.signal)
      : init.method === "PATCH"
        ? patch(JSON.parse(String(init.body)))
        : Promise.resolve(Response.json({ livekit_token: "test" })),
  );
  connectRoomSession({ ...session, createWebSocket: () => socket });
  socket.onopen?.(new Event("open"));
  const receive = (event: object) =>
    socket.onmessage?.(
      new MessageEvent("message", { data: JSON.stringify(event) }),
    );
  receive(authenticated);
  await vi.advanceTimersByTimeAsync(0);
  const setParticipants = vi.fn();
  const leave = vi.fn();
  vi.mocked(createLiveCall).mockReturnValue({
    wakeAgent: vi.fn(),
    collectVoice: vi.fn(),
    join,
    setParticipants,
    setMicrophone: vi.fn(),
    setInterpretationEnabled: vi.fn(),
    setInterpretationVolume: vi.fn(),
    setParticipantVolumes: vi.fn(),
    setOriginalVolumes: vi.fn(),
    setListenLang: vi.fn(),
    startShare: vi.fn(),
    stopShare: vi.fn(),
    watch: vi.fn(),
    setScreen: vi.fn(),
    setShareVolume: vi.fn(),
    startSound: vi.fn(),
    leave,
  });
  await joinRoomCall(
    session,
    {
      ...useRoomSession.getState().room!,
      hostId: "p_1",
      myId: "p_1",
      speakLang: "ko",
      listenLang: "ko",
      interpretationOn: true,
      invite: null,
      participants: [{ id: "p_1", nickname: "방장", speakLang: "ko" }],
    },
    resumedToken,
  );
  const update = vi.mocked(createLiveCall).mock.calls[0][2];
  setParticipants.mockClear();
  const reportGuest = () =>
    update({
      connection: "connected",
      micOn: false,
      interpretation: "off",
      soundBlocked: false,
      speaking: [],
      volumes: { p_2: 1 },
    });
  const live = vi.mocked(createLiveCall).mock.results[0].value;
  return {
    get,
    patch,
    live,
    reportGuest,
    setParticipants,
    receive,
    update,
    socket,
    leave,
  };
}

function delayedResponse() {
  let resolve!: (response: Response) => void;
  const promise = new Promise<Response>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

test("방 소켓에서 이미 받은 참여자 언어는 통화에 바로 반영하고 조회하지 않는다", async () => {
  const { get, reportGuest, setParticipants, receive } = await startCall();
  receive(joined);
  reportGuest();
  expect(get).toHaveBeenCalledTimes(1);
  expect(setParticipants).toHaveBeenCalledWith(
    expect.arrayContaining([
      expect.objectContaining({ participantId: "p_2", speakLang: "en" }),
    ]),
  );
});

test("입장 알림을 놓치면 한 번 조회해 방 명단과 통화 언어를 함께 갱신한다", async () => {
  const { get, reportGuest, setParticipants } = await startCall();
  get.mockResolvedValueOnce(Response.json(detail));
  reportGuest();
  await vi.advanceTimersByTimeAsync(0);
  expect(useRoomSession.getState().participants.p_2.speakLang).toBe("en");
  expect(setParticipants).toHaveBeenCalledWith(
    expect.arrayContaining([
      expect.objectContaining({ participantId: "p_2", speakLang: "en" }),
    ]),
  );
  await vi.advanceTimersByTimeAsync(6000);
  reportGuest();
  expect(get).toHaveBeenCalledTimes(2);
});

test.each([401, 403, 404])(
  "통화 중 참여자 조회가 %i로 거절되면 다시 조회하지 않는다",
  async (status) => {
    const { get, reportGuest, setParticipants } = await startCall();
    get.mockResolvedValueOnce(Response.json({}, { status }));
    reportGuest();
    await vi.advanceTimersByTimeAsync(0);
    expect(useRoomSession.getState().authErrorCode).toBeTruthy();
    for (let i = 0; i < 12; i++) {
      await vi.advanceTimersByTimeAsync(1000);
      reportGuest();
    }
    expect(get).toHaveBeenCalledTimes(2);
    expect(setParticipants).not.toHaveBeenCalled();
  },
);

test("통화 중 먼저 시작된 조회가 권한 상실 후 도착해도 명단을 전달하지 않는다", async () => {
  const { get, reportGuest, setParticipants } = await startCall();
  const pending = delayedResponse();
  get
    .mockReturnValueOnce(pending.promise)
    .mockResolvedValueOnce(Response.json({}, { status: 401 }));
  reportGuest();
  await refreshRoomSession();
  expect(get.mock.calls[1][0].aborted).toBe(true);
  pending.resolve(Response.json(detail));
  await vi.advanceTimersByTimeAsync(6000);
  reportGuest();
  expect(get).toHaveBeenCalledTimes(3);
  expect(setParticipants).not.toHaveBeenCalled();
  expect(useRoomSession.getState().participants).toEqual({});
});

test("통화 중 방 조회와 재시도를 중복하지 않고 복구한 참여자의 언어를 전달한다", async () => {
  const { get, reportGuest, setParticipants } = await startCall();
  const pending = delayedResponse();
  get
    .mockReturnValueOnce(pending.promise)
    .mockResolvedValueOnce(Response.json(detail));
  reportGuest();
  await vi.advanceTimersByTimeAsync(6000);
  reportGuest();
  expect(get).toHaveBeenCalledTimes(2);
  pending.resolve(Response.json({}, { status: 503 }));
  await vi.advanceTimersByTimeAsync(4999);
  reportGuest();
  expect(get).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(1);
  reportGuest();
  expect(get).toHaveBeenCalledTimes(3);
  expect(setParticipants).toHaveBeenCalledWith(
    expect.arrayContaining([
      expect.objectContaining({ participantId: "p_2", speakLang: "en" }),
    ]),
  );
  await vi.advanceTimersByTimeAsync(6000);
  reportGuest();
  expect(get).toHaveBeenCalledTimes(3);
});

test("빠르게 통화만 나가도 같은 연결 SID와 최신 버전으로 통화 후 대기 순서로 기록한다", async () => {
  const { update, leave } = await startCall();
  useRoomSession.setState({
    sessionVersion: callRequest.expected_session_version,
  });
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json(callResponse))
    .mockResolvedValueOnce(
      Response.json({ target: "room", session_version: 10 }),
    );
  vi.stubGlobal("fetch", fetch);
  update({
    connection: "connected",
    participantSid: callRequest.participant_sid,
    micOn: false,
    interpretation: "off",
    soundBlocked: false,
    speaking: [],
    volumes: {},
  });
  leaveRoomCall();
  await vi.advanceTimersByTimeAsync(0);
  expect(leave).toHaveBeenCalledTimes(1);
  expect(fetch).toHaveBeenCalledTimes(2);
  for (const [url, init] of fetch.mock.calls) {
    expect(url).toBe("/api/v1/rooms/r_7/participants/me/call");
    expect(init.method).toBe("PUT");
    expect(init.credentials).toBe("omit");
    expect(init.headers.Authorization).toBe("Bearer test");
  }
  expect(fetch.mock.calls.map(([, init]) => JSON.parse(init.body))).toEqual([
    callRequest,
    {
      ...callRequest,
      target: "room",
      expected_session_version: callResponse.session_version,
    },
  ]);
  expect(useRoomSession.getState().sessionVersion).toBe(10);
  expect(useRoomSession.getState().connectionState).toBe("connected");
  expect(useSession.getState().current?.roomId).toBe("r_7");
});

test("기존 탭이 4401로 종료되면 마이크가 켜진 통화를 닫고 재접속하지 않는다", async () => {
  const { update, socket, leave } = await startCall();
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  update({
    connection: "connected",
    micOn: true,
    interpretation: "off",
    soundBlocked: false,
    speaking: [],
    volumes: {},
  });
  expect(useRoomCall.getState().call?.micOn).toBe(true);
  socket.onclose?.({ code: 4401, reason: "" } as CloseEvent);
  await vi.advanceTimersByTimeAsync(30000);
  expect(useRoomSession.getState().authErrorCode).toBe("ROOM_TOKEN_INVALID");
  expect(useRoomCall.getState().call).toBeNull();
  expect(leave).toHaveBeenCalledTimes(1);
  expect(fetch).not.toHaveBeenCalled();
});

test.each([200, 503])(
  "복귀 통화는 연결 SID와 상태 응답(%i)을 확인한 뒤에만 나갈 수 있다",
  async (status) => {
    const join = vi.fn();
    const { update, leave } = await startCall("resumed", join);
    expect(join).toHaveBeenCalledWith(expect.any(String), "resumed");
    useRoomSession.setState({
      sessionVersion: callRequest.expected_session_version,
    });
    const pending = delayedResponse();
    const fetch = vi
      .fn()
      .mockReturnValueOnce(pending.promise)
      .mockResolvedValueOnce(
        Response.json({ target: "room", session_version: 10 }),
      );
    vi.stubGlobal("fetch", fetch);
    const connected: CallState = {
      connection: "connected",
      micOn: false,
      interpretation: "off",
      soundBlocked: false,
      speaking: [],
      volumes: {},
    };
    update(connected);
    leaveRoomCall();
    expect(leave).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
    update({
      ...connected,
      participantSid: callRequest.participant_sid,
    });
    await vi.advanceTimersByTimeAsync(0);
    leaveRoomCall();
    expect(leave).not.toHaveBeenCalled();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual(callRequest);
    pending.resolve(
      status === 200
        ? Response.json(callResponse)
        : Response.json({ code: "ROOM_SESSION_UNAVAILABLE" }, { status }),
    );
    await vi.advanceTimersByTimeAsync(0);
    const state = useRoomCall.getState();
    if (status === 503) expect(state.retryStatus).toBeTypeOf("function");
    else expect(state.restoring).toBe(false);
    leaveRoomCall();
    await vi.advanceTimersByTimeAsync(0);
    expect(leave).toHaveBeenCalledTimes(1);
    expect(useRoomCall.getState().call).toBeNull();
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(fetch.mock.calls[1][1].method).toBe("PUT");
    expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({
      ...callRequest,
      target: "room",
      expected_session_version:
        status === 200
          ? callResponse.session_version
          : callRequest.expected_session_version,
    });
  },
);

test("통화 복귀에 실패해도 방 퇴장 경고 없이 통화 재연결을 안내한다", async () => {
  const join = vi.fn().mockRejectedValueOnce(new Error("offline"));
  const { leave } = await startCall("resumed", join);
  expect(leave).toHaveBeenCalledTimes(1);
  const state = useRoomCall.getState();
  expect(state.call).toBeNull();
  expect(state.error).not.toMatch(/유예|퇴장|방에서 나가/);
  expect(state.error).toContain("다시 연결");
});

test("복귀 보고가 실패하고 종료 반영이 늦어지면 대기 전환을 다시 시도하고 수동 복구도 제공한다", async () => {
  const { update } = await startCall("resumed");
  const snapshot = { ...detail, my_session_version: 2 };
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({ code: "ROOM_SESSION_UNAVAILABLE" }, { status: 503 }),
    )
    .mockResolvedValueOnce(
      Response.json({ code: "ROOM_SESSION_CHANGED" }, { status: 409 }),
    )
    .mockResolvedValueOnce(Response.json(snapshot))
    .mockResolvedValueOnce(
      Response.json({ code: "ROOM_SESSION_UNAVAILABLE" }, { status: 503 }),
    )
    .mockResolvedValueOnce(Response.json(snapshot))
    .mockResolvedValueOnce(
      Response.json({ target: "room", session_version: 3 }),
    );
  vi.stubGlobal("fetch", fetch);
  update({
    connection: "connected",
    participantSid: "sid_new",
    micOn: false,
    interpretation: "off",
    soundBlocked: false,
    speaking: [],
    volumes: {},
  });
  await vi.advanceTimersByTimeAsync(0);
  leaveRoomCall();
  await vi.advanceTimersByTimeAsync(0);
  expect(fetch).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(1000);
  expect(fetch).toHaveBeenCalledTimes(4);
  expect(useRoomCall.getState().retryStatus).toBeTypeOf("function");
  useRoomCall.getState().retryStatus?.();
  await vi.advanceTimersByTimeAsync(0);
  expect(fetch.mock.calls.map(([, init]) => init.method)).toEqual([
    "PUT",
    "PUT",
    "GET",
    "PUT",
    "GET",
    "PUT",
  ]);
  for (const index of [3, 5]) {
    expect(JSON.parse(fetch.mock.calls[index][1].body)).toEqual({
      target: "room",
      participant_sid: "sid_new",
      expected_session_version: 2,
    });
  }
  expect(useRoomSession.getState().sessionVersion).toBe(3);
  expect(useRoomCall.getState().retryStatus).toBeNull();
});

test("듣기 모드 전환을 현재 통화에 적용하고 방을 나가면 초기화한다", async () => {
  const { reportGuest, live, patch } = await startCall();
  reportGuest();
  setRoomInterpretationEnabled(false);
  // 끄기는 서버 응답을 기다리지 않는다.
  expect(live.setInterpretationEnabled).toHaveBeenLastCalledWith(false);
  await vi.advanceTimersByTimeAsync(0);
  expect(patch).toHaveBeenLastCalledWith({ interpretation_on: false });
  expect(useRoomSession.getState().mySettings?.interpretationOn).toBe(false);
  setRoomInterpretationEnabled(true);
  // 켜기는 저장된 뒤에 바뀐다.
  expect(live.setInterpretationEnabled).toHaveBeenLastCalledWith(false);
  await vi.advanceTimersByTimeAsync(0);
  expect(patch).toHaveBeenLastCalledWith({ interpretation_on: true });
  expect(live.setInterpretationEnabled).toHaveBeenLastCalledWith(true);
  setRoomInterpretationEnabled(false);
  expect(useRoomCall.getState().originalOnly).toBe(true);
  useSession.setState({ current: null });
  expect(useRoomCall.getState().originalOnly).toBe(false);
});

test("통역 음량을 현재 통화에 적용하고 방을 나가면 초기화한다", async () => {
  await startCall();
  const live = vi.mocked(createLiveCall).mock.results[0].value;
  expect(live.setInterpretationVolume).toHaveBeenCalledWith(100);
  setRoomInterpretationVolume(145);
  expect(live.setInterpretationVolume).toHaveBeenLastCalledWith(145);
  leaveRoomCall();
  expect(useRoomCall.getState().interpretationVolume).toBe(145);
  useSession.setState({ current: null });
  expect(useRoomCall.getState().interpretationVolume).toBe(100);
});

test("상대 원음 음량은 통화에 전달하고 통화만 종료해도 방에서 유지한다", async () => {
  const { receive, reportGuest } = await startCall();
  receive(joined);
  reportGuest();
  const live = vi.mocked(createLiveCall).mock.results[0].value;
  setRoomParticipantVolume("p_2", 175);
  expect(live.setParticipantVolumes).toHaveBeenLastCalledWith({ p_2: 175 });
  leaveRoomCall();
  expect(useRoomSession.getState().participantVolumes).toEqual({ p_2: 175 });
});

test("고른 언어를 계약 형식으로 저장하고 통화와 다음 방의 기본값에 반영한다", async () => {
  const { live, patch, setParticipants } = await startCall();
  patch.mockResolvedValueOnce(Response.json(settingsResponse));
  saveRoomSettings({ listenLang: "ja" });
  expect(useRoomSettings.getState().pending).toEqual({ listenLang: "ja" });
  await vi.advanceTimersByTimeAsync(0);
  expect(patch).toHaveBeenCalledExactlyOnceWith(settingsRequest);
  expect(useRoomSettings.getState()).toEqual({ pending: {}, error: "" });
  expect(live.setListenLang).toHaveBeenCalledExactlyOnceWith("ja");
  expect(savedLanguages()).toEqual({ speakLang: "ko", listenLang: "ja" });
  saveRoomSettings({ speakLang: "en" });
  await vi.advanceTimersByTimeAsync(0);
  // 내 말하는 언어가 바뀌었다는 알림이 늦거나 없어도 명단은 맞는다.
  expect(useRoomSession.getState().participants.p_1.speakLang).toBe("en");
  expect(setParticipants).toHaveBeenLastCalledWith([
    expect.objectContaining({ participantId: "p_1", speakLang: "en" }),
  ]);
});

test("저장이 겹치면 하나씩 보내고 기다리는 동안 고른 값은 마지막 선택만 남긴다", async () => {
  const { patch, live } = await startCall();
  const first = delayedResponse();
  patch.mockReturnValueOnce(first.promise);
  saveRoomSettings({ listenLang: "ja" });
  // 라디오 버튼은 한 번 눌러도 두 번 알릴 수 있다.
  saveRoomSettings({ listenLang: "ja" });
  saveRoomSettings({ listenLang: "zh" });
  saveRoomSettings({ speakLang: "zh" });
  saveRoomSettings({ listenLang: "en" });
  await vi.advanceTimersByTimeAsync(0);
  expect(patch).toHaveBeenCalledTimes(1);
  first.resolve(Response.json({ ...detail.my_settings, listen_lang: "ja" }));
  await vi.advanceTimersByTimeAsync(0);
  expect(patch.mock.calls.map(([body]) => body)).toEqual([
    { listen_lang: "ja" },
    { speak_lang: "zh", listen_lang: "en" },
  ]);
  expect(live.setListenLang).toHaveBeenLastCalledWith("en");
  expect(useRoomSession.getState().mySettings).toMatchObject({
    speakLang: "zh",
    listenLang: "en",
  });
  expect(useRoomSettings.getState().pending).toEqual({});
});

test("언어 저장에 실패하면 이전 설정을 유지해 알리고 그새 다시 고른 값은 저장한다", async () => {
  const { patch, live } = await startCall();
  const rejected = () => Response.json({ code: "INVALID" }, { status: 422 });
  patch.mockResolvedValueOnce(rejected());
  saveRoomSettings({ listenLang: "ja" });
  await vi.advanceTimersByTimeAsync(0);
  expect(useRoomSettings.getState().pending).toEqual({});
  expect(useRoomSettings.getState().error).toContain("이전 언어를 유지");
  expect(useRoomSession.getState().mySettings?.listenLang).toBe("ko");
  expect(live.setListenLang).not.toHaveBeenCalled();
  expect(savedLanguages().listenLang).not.toBe("ja");
  patch.mockResolvedValueOnce(rejected());
  saveRoomSettings({ listenLang: "ja" });
  saveRoomSettings({ listenLang: "zh" });
  await vi.advanceTimersByTimeAsync(0);
  expect(useRoomSettings.getState().error).toBe("");
  expect(useRoomSession.getState().mySettings?.listenLang).toBe("zh");
});

test("통역 끄기는 저장에 실패해도 내 기기에서 원음을 유지하고 켜기는 저장돼야 바뀐다", async () => {
  const { patch, live, get } = await startCall();
  patch.mockRejectedValue(new TypeError("offline"));
  get.mockImplementation(async () => Response.json(detail));
  setRoomInterpretationEnabled(false);
  await vi.advanceTimersByTimeAsync(0);
  expect(useRoomSettings.getState().error).toContain("다른 사람");
  // 응답만 잃었을 수 있어 다시 조회한다. 서버 값이 켜짐이어도 원음을 유지한다.
  expect(get).toHaveBeenCalledTimes(2);
  expect(useRoomSession.getState().mySettings?.interpretationOn).toBe(true);
  expect(useRoomCall.getState().originalOnly).toBe(true);
  get.mockImplementation(async () =>
    Response.json({
      ...detail,
      my_settings: { ...detail.my_settings, interpretation_on: false },
    }),
  );
  setRoomInterpretationEnabled(true);
  await vi.advanceTimersByTimeAsync(0);
  expect(useRoomSettings.getState().error).toContain("켜지 못해");
  expect(useRoomCall.getState().originalOnly).toBe(true);
  expect(live.setInterpretationEnabled).toHaveBeenLastCalledWith(false);
  // 켜는 요청이 끝나기 전에 다시 끄면 늦은 성공이 통역을 켜지 않는다.
  const turningOn = delayedResponse();
  patch.mockReturnValueOnce(turningOn.promise);
  setRoomInterpretationEnabled(true);
  setRoomInterpretationEnabled(false);
  turningOn.resolve(Response.json(detail.my_settings));
  await vi.advanceTimersByTimeAsync(0);
  expect(useRoomCall.getState().originalOnly).toBe(true);
  expect(live.setInterpretationEnabled).not.toHaveBeenCalledWith(true);
});

test("저장은 됐고 응답만 잃었으면 조회한 값으로 확인해 실패로 알리지 않는다", async () => {
  const { patch, live, get } = await startCall();
  patch.mockRejectedValue(new TypeError("offline"));
  const saved = { ...detail.my_settings, listen_lang: "ja" };
  get.mockImplementation(async () =>
    Response.json({ ...detail, my_settings: saved }),
  );
  setRoomInterpretationEnabled(false);
  saveRoomSettings({ listenLang: "ja" });
  setRoomInterpretationEnabled(true);
  await vi.advanceTimersByTimeAsync(0);
  expect(useRoomSettings.getState()).toEqual({ pending: {}, error: "" });
  expect(live.setListenLang).toHaveBeenLastCalledWith("ja");
  expect(savedLanguages().listenLang).toBe("ja");
  expect(useRoomCall.getState().originalOnly).toBe(false);
  // 조회까지 실패하면 저장됐는지 알 수 없으므로 실패로 알린다.
  get.mockRejectedValue(new TypeError("offline"));
  saveRoomSettings({ listenLang: "zh" });
  await vi.advanceTimersByTimeAsync(0);
  expect(useRoomSettings.getState().error).toContain("이전 언어를 유지");
});

test("저장 전에 시작된 방 조회가 늦게 끝나도 새 설정을 되돌리지 않는다", async () => {
  const { patch, get, live } = await startCall();
  const stale = delayedResponse();
  get.mockReturnValueOnce(stale.promise).mockResolvedValueOnce(
    Response.json({
      ...detail,
      my_settings: { ...detail.my_settings, listen_lang: "ja" },
    }),
  );
  void refreshRoomSession();
  saveRoomSettings({ listenLang: "ja" });
  await vi.advanceTimersByTimeAsync(0);
  expect(patch).toHaveBeenCalledTimes(1);
  expect(get.mock.calls[1][0].aborted).toBe(true);
  stale.resolve(Response.json(detail));
  await vi.advanceTimersByTimeAsync(0);
  expect(get).toHaveBeenCalledTimes(3);
  expect(useRoomSession.getState().mySettings?.listenLang).toBe("ja");
  expect(live.setListenLang).toHaveBeenCalledExactlyOnceWith("ja");
});

test("방이나 토큰이 바뀌면 늦은 저장 응답과 기다리던 선택을 버린다", async () => {
  const { patch } = await startCall();
  const late = delayedResponse();
  patch.mockReturnValueOnce(late.promise);
  saveRoomSettings({ listenLang: "ja" });
  saveRoomSettings({ speakLang: "ja" });
  useSession.setState((s) => ({
    current: s.current && { ...s.current, roomToken: "resumed" },
  }));
  expect(useRoomSettings.getState().pending).toEqual({});
  late.resolve(Response.json(settingsResponse));
  await vi.advanceTimersByTimeAsync(0);
  expect(patch).toHaveBeenCalledTimes(1);
  expect(useRoomSession.getState().mySettings?.listenLang).toBe("ko");
  // 이전 요청이 끝나지 않았어도 새 토큰의 저장은 바로 보낸다.
  saveRoomSettings({ listenLang: "en" });
  await vi.advanceTimersByTimeAsync(0);
  expect(useRoomSession.getState().mySettings?.listenLang).toBe("en");
});

test("설정 저장이 401로 거절되면 방 조회로 확인하고 통화를 끝낸다", async () => {
  const { patch, get, leave } = await startCall();
  const expired = () =>
    Response.json({ code: "ROOM_TOKEN_INVALID" }, { status: 401 });
  patch.mockResolvedValueOnce(expired());
  get.mockResolvedValueOnce(expired());
  saveRoomSettings({ listenLang: "ja" });
  saveRoomSettings({ speakLang: "ja" });
  await vi.advanceTimersByTimeAsync(0);
  expect(useRoomSession.getState().authErrorCode).toBe("ROOM_TOKEN_INVALID");
  expect(leave).toHaveBeenCalledTimes(1);
  expect(patch).toHaveBeenCalledTimes(1);
  saveRoomSettings({ listenLang: "en" });
  await vi.advanceTimersByTimeAsync(0);
  expect(patch).toHaveBeenCalledTimes(1);
});

test("상대의 언어 변경은 알림과 재조회 모두 통화에 전달하고 다시 연결하는 동안의 빈 명단은 전달하지 않는다", async () => {
  const { receive, get, setParticipants, live, socket } = await startCall();
  receive(joined);
  setParticipants.mockClear();
  const guest = joined.data.participant;
  receive({
    type: "participant.updated",
    data: { participant: { ...guest, speak_lang: "zh" }, count: 2 },
  });
  const speaks = (lang: string) =>
    expect.arrayContaining([
      expect.objectContaining({ participantId: "p_2", speakLang: lang }),
    ]);
  expect(setParticipants).toHaveBeenLastCalledWith(speaks("zh"));
  // 알림을 놓친 변경은 다시 연결한 뒤의 조회로 받는다.
  get.mockResolvedValueOnce(
    Response.json({
      ...detail,
      my_settings: { ...detail.my_settings, listen_lang: "en" },
    }),
  );
  socket.onclose?.(new CloseEvent("close", { code: 1006 }));
  await vi.advanceTimersByTimeAsync(5000);
  socket.onopen?.(new Event("open"));
  receive(authenticated);
  await vi.advanceTimersByTimeAsync(0);
  expect(setParticipants).toHaveBeenLastCalledWith(speaks("en"));
  expect(live.setListenLang).toHaveBeenLastCalledWith("en");
  const calls = setParticipants.mock.calls.length;
  useRoomSession.setState({ room: null, participants: {}, mySettings: null });
  expect(setParticipants).toHaveBeenCalledTimes(calls);
  expect(live.setListenLang).toHaveBeenCalledTimes(1);
});

test("팀원 음소거는 음량을 기억해 해제하면 돌아오고 나간 사람의 것은 지운다", async () => {
  const { receive, live, get } = await startCall();
  receive(joined);
  setRoomParticipantVolume("p_2", 140);
  setRoomParticipantMuted("p_2", true);
  expect(live.setParticipantVolumes).toHaveBeenLastCalledWith({ p_2: 0 });
  // 다시 조회해도 남아 있는 사람의 음소거는 풀리지 않는다.
  get.mockResolvedValueOnce(Response.json(detail));
  await refreshRoomSession();
  expect(live.setParticipantVolumes).toHaveBeenLastCalledWith({ p_2: 0 });
  setRoomParticipantMuted("p_2", false);
  expect(live.setParticipantVolumes).toHaveBeenLastCalledWith({ p_2: 140 });
  setRoomParticipantMuted("p_2", true);
  receive({
    type: "participant.left",
    data: { participant_id: "p_2", reason: "left", count: 1 },
  });
  expect(live.setParticipantVolumes).toHaveBeenLastCalledWith({});
  expect(useRoomSession.getState().mutedParticipants).toEqual([]);
});

test("듣기 끄기는 저장하지 않고 다른 방에 들어가면 켜진 상태로 시작한다", async () => {
  await startCall();
  useAudio.setState({ deafened: true });
  setRoomOriginalVolume("en", 50);
  leaveRoomCall();
  expect(useAudio.getState().deafened).toBe(true);
  expect(localStorage.getItem("pingpong.audio.v1") ?? "").not.toContain(
    "deafened",
  );
  useSession.setState((s) => ({
    current: s.current && { ...s.current, roomId: "r_8", roomToken: "next" },
  }));
  expect(useAudio.getState().deafened).toBe(false);
  expect(useRoomCall.getState().originalVolumes).toEqual({});
});

test("음성 명령으로 팀원 음량을 비율로 바꾸고 방에 없는 사람이면 실패를 알린다", async () => {
  const { receive, live } = await startCall();
  receive(joined);
  setRoomParticipantVolume("p_2", 80);
  expect(scaleRoomParticipantVolume("p_2", 50)).toEqual({
    before: 80,
    after: 40,
  });
  expect(live.setParticipantVolumes).toHaveBeenLastCalledWith({ p_2: 40 });
  expect(scaleRoomParticipantVolume("p_2", 33)).toEqual({
    before: 40,
    after: 13,
  });
  expect(scaleRoomParticipantVolume("p_2", 9000)?.after).toBe(200);
  expect(scaleRoomParticipantVolume("p_2", -10)?.after).toBe(0);
  const calls = live.setParticipantVolumes.mock.calls.length;
  // 내 목소리는 내 기기에서 재생하지 않으므로 나도 조절 대상이 아니다.
  for (const id of ["p_gone", "p_1", "toString"])
    expect(scaleRoomParticipantVolume(id, 50)).toBeNull();
  expect(live.setParticipantVolumes).toHaveBeenCalledTimes(calls);
  expect(useRoomSession.getState().participantVolumes).toEqual({ p_2: 0 });
});

test("음성 명령으로 원음을 켜면 고른 비율을 지키고 없으면 30%로 시작한다", async () => {
  const { live, patch } = await startCall();
  setOriginalAudio("ja", true);
  expect(live.setOriginalVolumes).toHaveBeenLastCalledWith({ ja: 30 });
  setRoomOriginalVolume("ja", 70);
  setOriginalAudio("ja", true);
  expect(live.setOriginalVolumes).toHaveBeenLastCalledWith({ ja: 70 });
  setOriginalAudio("ja", false);
  setOriginalAudio("en", true);
  expect(live.setOriginalVolumes).toHaveBeenLastCalledWith({ ja: 0, en: 30 });
  await vi.advanceTimersByTimeAsync(0);
  expect(patch).not.toHaveBeenCalled();
});

const shareSettings = {
  resolution: "720p",
  frameRate: 30,
  audio: false,
} as const;

test("화면 고르기를 취소하면 아무것도 보내지 않고 통화를 유지한다", async () => {
  const { live, reportGuest, leave } = await startCall();
  reportGuest();
  vi.stubGlobal("navigator", {
    mediaDevices: {
      getDisplayMedia: vi.fn().mockRejectedValue(new Error("NotAllowedError")),
    },
  });
  expect(await startRoomShare(shareSettings)).toBe(false);
  expect(live.startShare).not.toHaveBeenCalled();
  expect(leave).not.toHaveBeenCalled();
  const { call, error, shareNotice, sharePending } = useRoomCall.getState();
  expect(call?.connection).toBe("connected");
  expect(error).toBe("");
  expect(shareNotice).toContain("공유를 시작하지 않았어요");
  expect(sharePending).toBe(false);
});

test("화면을 고르는 사이에 통화를 나가면 캡처를 멈추고, 고르는 창은 하나만 띄운다", async () => {
  const { live, reportGuest } = await startCall();
  reportGuest();
  const video = { stop: vi.fn() };
  let pick!: () => void;
  const getDisplayMedia = vi.fn(
    () =>
      new Promise((resolve) => {
        pick = () =>
          resolve({ getVideoTracks: () => [video], getAudioTracks: () => [] });
      }),
  );
  vi.stubGlobal("navigator", { mediaDevices: { getDisplayMedia } });
  const first = startRoomShare(shareSettings);
  expect(await startRoomShare(shareSettings)).toBe(false);
  expect(getDisplayMedia).toHaveBeenCalledTimes(1);
  leaveRoomCall();
  pick();
  expect(await first).toBe(false);
  expect(video.stop).toHaveBeenCalledOnce();
  expect(live.startShare).not.toHaveBeenCalled();
  expect(useRoomCall.getState().sharePending).toBe(false);
});

test("호출 대기 중 퇴장하면 이전 워커의 응답을 버린다", async () => {
  const { live, update, reportGuest } = await startCall();
  reportGuest();
  expect(await wakeRoomAgent()).toBe("unavailable");
  expect(live.wakeAgent).not.toHaveBeenCalled();
  update({
    connection: "connected",
    micOn: true,
    participantSid: "sid",
    interpretation: "off",
    soundBlocked: false,
    speaking: [],
    volumes: {},
  });
  live.wakeAgent.mockResolvedValue("ready");
  const result = wakeRoomAgent();
  leaveRoomCall();
  expect(await result).toBe("unavailable");
  expect(live.wakeAgent).toHaveBeenCalledOnce();
});
