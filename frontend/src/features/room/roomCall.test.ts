import { afterEach, expect, test, vi } from "vitest";
import authenticated from "../../../../contracts/websocket/auth.ok.json";
import joined from "../../../../contracts/websocket/participant.joined.json";
import callRequest from "../../../../contracts/room/call-state.request.json";
import callResponse from "../../../../contracts/room/call-state.response.json";
import detail from "../../../../contracts/room/detail.response.json";
import { createLiveCall, type CallState } from "../call/liveCall";
import {
  joinRoomCall,
  leaveRoomCall,
  setRoomInterpretationEnabled,
  setRoomInterpretationVolume,
  useRoomCall,
} from "./roomCall";
import {
  connectRoomSession,
  disconnectRoomSession,
  refreshRoomSession,
  setRoomParticipantVolume,
  useRoomSession,
} from "./roomSession";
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
  vi.stubGlobal("fetch", (_url: string, init: RequestInit) =>
    init.method === "GET"
      ? get(init.signal)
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
    collectVoice: vi.fn(),
    join,
    setParticipants,
    setMicrophone: vi.fn(),
    setInterpretationEnabled: vi.fn(),
    setInterpretationVolume: vi.fn(),
    setParticipantVolumes: vi.fn(),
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
  return { get, reportGuest, setParticipants, receive, update, socket, leave };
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
  const { reportGuest } = await startCall();
  reportGuest();
  const live = vi.mocked(createLiveCall).mock.results[0].value;
  setRoomInterpretationEnabled(false);
  expect(live.setInterpretationEnabled).toHaveBeenLastCalledWith(false);
  setRoomInterpretationEnabled(true);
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
