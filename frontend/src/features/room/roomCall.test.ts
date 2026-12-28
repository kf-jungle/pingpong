import { afterEach, expect, test, vi } from "vitest";
import authenticated from "../../../../contracts/websocket/auth.ok.json";
import joined from "../../../../contracts/websocket/participant.joined.json";
import detail from "../../../../contracts/room/detail.response.json";
import { createLiveCall } from "../call/liveCall";
import { joinRoomCall, leaveRoomCall } from "./roomCall";
import {
  connectRoomSession,
  disconnectRoomSession,
  refreshRoomSession,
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

async function startCall() {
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
  vi.mocked(createLiveCall).mockReturnValue({
    join: vi.fn(),
    setParticipants,
    setMicrophone: vi.fn(),
    startSound: vi.fn(),
    leave: vi.fn(),
  });
  await joinRoomCall(session, {
    ...useRoomSession.getState().room!,
    hostId: "p_1",
    myId: "p_1",
    speakLang: "ko",
    listenLang: "ko",
    interpretationOn: true,
    invite: null,
    participants: [{ id: "p_1", nickname: "방장", speakLang: "ko" }],
  });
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
  return { get, reportGuest, setParticipants, receive };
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
