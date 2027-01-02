/// <reference types="node" />
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router";
import { CodeScreen } from "../onboarding/CodeScreen";
import { enterInvitedRoom, useDemo, read } from "../../app/store";
import { CallHeader, Participants } from "../call/Controls";
import { CurrentRoom } from "./CurrentRoom";
import { useRoom } from "./useRoom";
import { RoomRealtime } from "./RoomRealtime";
import * as roomCall from "./roomCall";
import { useSession } from "./session";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { ApiError } from "../../shared/api/client";
import { RoomStatusBanner } from "../call/RoomStatusBanner";
import { createRoomApi, defaultRoomApi, type FetchRoomDetail } from "./roomApi";
import {
  parseRoomWsEvent,
  roomDetailSchema,
  type RoomDetail,
} from "./roomSchemas";
import {
  connectRoomSession,
  closeUtteranceCheck,
  disconnectRoomSession,
  leaveRoomSession,
  refreshRoomSession,
  setRoomListeningMode,
  setRoomParticipantVolume,
  useRoomSession,
} from "./roomSession";
import { buildRoomWsUrl, type WebSocketLike } from "./roomSocket";
import * as departure from "./departure";
import * as roomTerms from "../glossary/roomTerms";
import { RoomGlossary } from "../glossary/RoomGlossary";
import { AgentReplyNotice } from "../agent/AgentReplyNotice";
import { setReadAloud } from "../agent/readAloud";

function loadContract(relativePath: string): string {
  return readFileSync(
    resolve(process.cwd(), "..", "contracts", relativePath),
    "utf8",
  );
}

function loadRoomDetail(): RoomDetail {
  return roomDetailSchema.parse(
    JSON.parse(loadContract("room/detail.response.json")),
  );
}

class FakeWebSocket implements WebSocketLike {
  readyState = 0;
  url: string;
  sent: string[] = [];
  closedWith: { code?: number; reason?: string } | null = null;
  onopen: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;

  constructor(url: string) {
    this.url = url;
  }

  send(data: string) {
    this.sent.push(data);
  }

  close(code?: number, reason?: string) {
    this.readyState = 3;
    this.closedWith = { code, reason };
  }

  emitOpen() {
    this.readyState = 1;
    this.onopen?.(new Event("open"));
  }

  emitMessage(payload: string) {
    this.onmessage?.(new MessageEvent("message", { data: payload }));
  }

  emitClose(code: number, reason = "") {
    this.readyState = 3;
    this.onclose?.({ code, reason } as CloseEvent);
  }
}

beforeEach(() => {
  vi.useFakeTimers();
  disconnectRoomSession();
});

afterEach(() => {
  cleanup();
  useSession.setState({ current: null });
  disconnectRoomSession();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

test("계약 예시 JSON의 방 WebSocket 이벤트와 방 조회 응답을 모두 검증한다", () => {
  for (const name of [
    "auth.ok.json",
    "auth.error.invalid.json",
    "auth.error.forbidden.json",
    "participant.joined.json",
    "participant.left.json",
    "room.updated.json",
    "participant.updated.json",
    "glossary.updated.json",
    "glossary.updated.reload.json",
    "interpretation.status.json",
    "voice_clone.status.json",
    "utterance.reported.json",
    "client.command.json",
    "client.command.mute.json",
    "client.command.original.json",
    "client.command.set_listen_lang.json",
    "client.command.create_room.json",
    "agent.reply.json",
    "agent.reply.term.json",
    "agent.reply.room_code.json",
    "agent.confirm_request.json",
    "agent.confirm_request.create_room.json",
    "agent.confirm_request.invite_friend.json",
  ]) {
    expect(parseRoomWsEvent(loadContract(`websocket/${name}`))).not.toBeNull();
  }
  const detail = loadRoomDetail();
  expect(detail.myParticipantId).toBe("p_1");
  expect(detail.participants).toHaveLength(2);
  expect(
    roomDetailSchema.parse({
      ...JSON.parse(loadContract("room/detail.response.json")),
      invite: null,
    }).invite,
  ).toBeNull();
  expect(parseRoomWsEvent("not-json")).toBeNull();
});

test.each([
  [
    "https://ping-pong.tech",
    "https://api.ping-pong.tech",
    "wss://api.ping-pong.tech",
  ],
  ["http://localhost:5173", "", "ws://localhost:5173"],
])(
  "%s에서 방 조회와 WebSocket이 같은 API 서버로 연결된다",
  async (pageOrigin, apiOrigin, wsOrigin) => {
    vi.stubGlobal("location", new URL(pageOrigin));
    const response = new Response(loadContract("room/detail.response.json"));
    const request = vi.fn().mockResolvedValue(response);
    vi.stubGlobal("fetch", request);

    await defaultRoomApi.fetchRoomDetail("r_7", "test-token");
    const [url, init] = request.mock.calls[0];
    expect(url).toBe(`${apiOrigin}/api/v1/rooms/r_7`);
    expect(init.headers.Authorization).toBe("Bearer test-token");
    expect(init.credentials).not.toBe("include");
    expect(buildRoomWsUrl("r_7")).toBe(`${wsOrigin}/ws/rooms/r_7`);
  },
);

test("방 조회 API는 Authorization Bearer 헤더로 room_token을 전달한다", async () => {
  let receivedAuth = "";
  let receivedPath = "";
  const api = createRoomApi(async (path, init) => {
    receivedPath = path;
    receivedAuth = new Headers(init.headers).get("Authorization") ?? "";
    return new Response(loadContract("room/detail.response.json"), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  });

  const detail = await api.fetchRoomDetail("r_7", "secret-room-token");
  expect(receivedPath).toBe("/api/v1/rooms/r_7");
  expect(receivedAuth).toBe("Bearer secret-room-token");
  expect(detail.room.name).toBe("에란겔 스쿼드");
});

test("첫 메시지 인증 후 참여자·통역 장애·복구·목소리 복제 상태가 새로고침 없이 반영된다", async () => {
  const sockets: FakeWebSocket[] = [];
  const fetchRoomDetail = vi.fn(async () => loadRoomDetail());

  render(<RoomStatusBanner />);
  expect(screen.queryByRole("alert")).toBeNull();

  connectRoomSession({
    roomId: "r_7",
    roomToken: "r_7.p_1.token",
    wsBaseUrl: "ws://localhost:8080",
    fetchRoomDetail,
    createWebSocket: (url) => {
      const ws = new FakeWebSocket(url);
      sockets.push(ws);
      return ws;
    },
  });

  expect(sockets[0].url).toBe("ws://localhost:8080/ws/rooms/r_7");
  await act(async () => {
    sockets[0].emitOpen();
  });
  expect(JSON.parse(sockets[0].sent[0])).toEqual({
    type: "auth",
    data: { room_token: "r_7.p_1.token" },
  });

  await act(async () => {
    sockets[0].emitMessage(loadContract("websocket/auth.ok.json"));
    await Promise.resolve();
  });
  expect(fetchRoomDetail).toHaveBeenCalledTimes(1);
  expect(useRoomSession.getState().connectionState).toBe("connected");

  // 사용자 청취 설정(번역음, p_2 음량 20%)을 지정한 뒤 통역 장애를 일으킨다.
  act(() => {
    setRoomListeningMode("translated");
    setRoomParticipantVolume("p_2", 20);
  });

  act(() => {
    sockets[0].emitMessage(
      loadContract("websocket/interpretation.status.json"),
    );
  });
  expect(useRoomSession.getState().listeningMode).toBe("original");
  expect(screen.getByRole("alert").textContent).toContain(
    "통역이 잠시 멈췄어요",
  );

  // 복구되면 장애 전에 저장한 청취 방식과 음량(20%)으로 돌아온다.
  act(() => {
    sockets[0].emitMessage(
      JSON.stringify({
        type: "interpretation.status",
        data: { state: "recovered", stage: null },
      }),
    );
  });
  expect(useRoomSession.getState().listeningMode).toBe("translated");
  expect(useRoomSession.getState().participantVolumes["p_2"]).toBe(20);
  expect(screen.queryByRole("alert")).toBeNull();

  // 본인에게 전달된 목소리 복제 상태가 반영된다.
  act(() => {
    sockets[0].emitMessage(loadContract("websocket/voice_clone.status.json"));
  });
  expect(useRoomSession.getState().voiceCloneStatus).toEqual({
    voiceSampleId: "vs_123",
    state: "collecting",
    attempt: 2,
    reason: "TOO_NOISY",
  });
  expect(screen.getByRole("status").textContent).toContain(
    "목소리 복제를 준비 중",
  );
});

test("연결이 끊기면 재연결 후 재전송 없이 GET /rooms/{room_id}로 방 상태를 복원한다", async () => {
  const sockets: FakeWebSocket[] = [];
  const firstDetail = loadRoomDetail();
  const secondDetail: RoomDetail = {
    ...firstDetail,
    participants: [
      firstDetail.participants[0],
      {
        participantId: "p_3",
        number: 3,
        nickname: "민수",
        speakLang: "ja",
      },
    ],
  };
  const fetchRoomDetail = vi
    .fn<() => Promise<RoomDetail>>()
    .mockResolvedValueOnce(firstDetail)
    .mockResolvedValueOnce(secondDetail);

  render(<RoomStatusBanner />);

  connectRoomSession({
    roomId: "r_7",
    roomToken: "r_7.p_1.token",
    wsBaseUrl: "ws://localhost:8080",
    reconnectDelaysMs: [1000],
    fetchRoomDetail,
    createWebSocket: (url) => {
      const ws = new FakeWebSocket(url);
      sockets.push(ws);
      return ws;
    },
  });

  await act(async () => {
    sockets[0].emitOpen();
    sockets[0].emitMessage(loadContract("websocket/auth.ok.json"));
    await Promise.resolve();
  });
  act(() => {
    setRoomParticipantVolume("p_1", 80);
    setRoomParticipantVolume("p_2", 50);
  });

  // 비정상 끊김 → 재연결 배너 표시 → 수동 재연결 클릭
  act(() => {
    sockets[0].emitClose(1006, "network_drop");
  });
  expect(useRoomSession.getState().connectionState).toBe("reconnecting");
  fireEvent.click(screen.getByRole("button", { name: "직접 다시 연결" }));
  expect(sockets).toHaveLength(2);

  await act(async () => {
    sockets[1].emitOpen();
    sockets[1].emitMessage(loadContract("websocket/auth.ok.json"));
    await Promise.resolve();
  });

  expect(fetchRoomDetail).toHaveBeenCalledTimes(2);
  const state = useRoomSession.getState();
  expect(Object.keys(state.participants)).toEqual(["p_1", "p_3"]);
  // 끊긴 사이 퇴장한 p_2의 음량은 제거되고 남은 p_1의 음량은 유지된다.
  expect(state.participantVolumes).toEqual({ p_1: 80 });
});

test("만료·퇴장·권한 거부 토큰은 자동 재연결을 중단하고 안내를 표시한다", async () => {
  const sockets: FakeWebSocket[] = [];
  render(<RoomStatusBanner />);

  connectRoomSession({
    roomId: "r_7",
    roomToken: "expired-token",
    wsBaseUrl: "ws://localhost:8080",
    reconnectDelaysMs: [500],
    fetchRoomDetail: vi.fn(),
    createWebSocket: (url) => {
      const ws = new FakeWebSocket(url);
      sockets.push(ws);
      return ws;
    },
  });

  act(() => {
    sockets[0].emitOpen();
    sockets[0].emitMessage(loadContract("websocket/auth.error.invalid.json"));
    sockets[0].emitClose(4401, "ROOM_TOKEN_INVALID");
  });

  await act(async () => {
    vi.advanceTimersByTime(5000);
  });

  expect(sockets).toHaveLength(1);
  expect(useRoomSession.getState().connectionState).toBe("disconnected");
  expect(useRoomSession.getState().authErrorCode).toBe("ROOM_TOKEN_INVALID");
  expect(screen.getByRole("alert").textContent).toContain(
    "초대 코드로 다시 입장",
  );
});

test("이전 방의 늦은 조회 응답은 새 방 상태를 덮어쓰지 않고, 재조회 401은 연결을 중단한다", async () => {
  const sockets: FakeWebSocket[] = [];
  let resolveOldRoom: ((detail: RoomDetail) => void) | null = null;

  connectRoomSession({
    roomId: "r_old",
    roomToken: "old-token",
    wsBaseUrl: "ws://localhost:8080",
    fetchRoomDetail: () =>
      new Promise<RoomDetail>((resolve) => {
        resolveOldRoom = resolve;
      }),
    createWebSocket: (url) => {
      const ws = new FakeWebSocket(url);
      sockets.push(ws);
      return ws;
    },
  });

  act(() => {
    sockets[0].emitOpen();
    sockets[0].emitMessage(
      JSON.stringify({
        type: "auth.ok",
        data: { room_id: "r_old", participant_id: "p_1" },
      }),
    );
  });

  connectRoomSession({
    roomId: "r_new",
    roomToken: "new-token",
    wsBaseUrl: "ws://localhost:8080",
    fetchRoomDetail: async () => {
      throw new ApiError("ROOM_TOKEN_INVALID", 401);
    },
    createWebSocket: (url) => {
      const ws = new FakeWebSocket(url);
      sockets.push(ws);
      return ws;
    },
  });

  await act(async () => {
    resolveOldRoom?.(loadRoomDetail());
    await Promise.resolve();
  });
  expect(useRoomSession.getState().roomId).toBe("r_new");
  expect(useRoomSession.getState().room).toBeNull();

  await act(async () => {
    sockets[1].emitOpen();
    sockets[1].emitMessage(
      JSON.stringify({
        type: "auth.ok",
        data: { room_id: "r_new", participant_id: "p_1" },
      }),
    );
    await Promise.resolve();
  });

  expect(useRoomSession.getState().authErrorCode).toBe("ROOM_TOKEN_INVALID");
  expect(sockets[1].closedWith?.code).toBe(1000);
});

function connectWithPendingDetail() {
  const sockets: FakeWebSocket[] = [];
  let resolveDetail!: (detail: RoomDetail) => void;
  const pending = new Promise<RoomDetail>((resolve) => {
    resolveDetail = resolve;
  });
  const fetchRoomDetail = vi
    .fn(() => Promise.resolve(loadRoomDetail()))
    .mockReturnValueOnce(pending);
  connectRoomSession({
    roomId: "r_7",
    roomToken: "token",
    fetchRoomDetail,
    createWebSocket: (url) => {
      const ws = new FakeWebSocket(url);
      sockets.push(ws);
      return ws;
    },
  });
  sockets[0].emitOpen();
  sockets[0].emitMessage(loadContract("websocket/auth.ok.json"));
  return { sockets, resolveDetail, fetchRoomDetail };
}

test("방 조회 중 도착한 퇴장과 통역 장애를 늦은 조회 응답이 되돌리지 않는다", async () => {
  const { sockets, resolveDetail } = connectWithPendingDetail();
  sockets[0].emitMessage(loadContract("websocket/participant.left.json"));
  sockets[0].emitMessage(loadContract("websocket/interpretation.status.json"));
  expect(useRoomSession.getState().listeningMode).toBe("original");
  resolveDetail(loadRoomDetail());
  await Promise.resolve();
  expect(Object.keys(useRoomSession.getState().participants)).toEqual(["p_1"]);
  expect(useRoomSession.getState().interpretationStatus.state).toBe("failed");
  expect(useRoomSession.getState().listeningMode).toBe("original");
});

test("같은 방에 재접속한 뒤 이전 연결의 응답은 무시한다", async () => {
  const { sockets, resolveDetail, fetchRoomDetail } =
    connectWithPendingDetail();
  sockets[0].emitClose(1006);
  vi.advanceTimersByTime(1000);
  sockets[1].emitOpen();
  sockets[1].emitMessage(loadContract("websocket/auth.ok.json"));
  await Promise.resolve();
  expect(fetchRoomDetail).toHaveBeenCalledTimes(2);
  resolveDetail({ ...loadRoomDetail(), participants: [] });
  await Promise.resolve();
  expect(Object.keys(useRoomSession.getState().participants)).toEqual([
    "p_1",
    "p_2",
  ]);
});

test("재접속 인증 전 이벤트와 다른 방의 인증 응답은 반영하지 않는다", () => {
  const { sockets, fetchRoomDetail } = connectWithPendingDetail();
  sockets[0].emitClose(1006);
  vi.advanceTimersByTime(1000);
  sockets[1].emitOpen();
  sockets[1].emitMessage(loadContract("websocket/interpretation.status.json"));
  sockets[1].emitMessage(
    loadContract("websocket/auth.ok.json").replace("r_7", "r_9"),
  );
  expect(useRoomSession.getState().interpretationStatus.state).toBe("ok");
  expect(fetchRoomDetail).toHaveBeenCalledTimes(1);
});

test("다른 참여자의 퇴장 이벤트가 중복돼도 한 번만 알리고 내 퇴장에는 울리지 않는다", async () => {
  const sound = vi
    .spyOn(departure, "playDeparture")
    .mockImplementation(() => {});
  const { sockets, resolveDetail } = connectWithPendingDetail();
  resolveDetail(loadRoomDetail());
  await Promise.resolve();
  const left = loadContract("websocket/participant.left.json");
  expect(sound).not.toHaveBeenCalled();
  sockets[0].emitMessage(left);
  expect(sound).toHaveBeenCalledTimes(1);
  sockets[0].emitMessage(left);
  sockets[0].emitMessage(left.replace("p_2", "p_1"));
  expect(sound).toHaveBeenCalledTimes(1);
});

test("통역 장애 중 직접 조절한 원음 음량은 복구 후에도 유지한다", async () => {
  const { sockets, resolveDetail } = connectWithPendingDetail();
  resolveDetail(loadRoomDetail());
  await Promise.resolve();
  setRoomListeningMode("translated");
  setRoomParticipantVolume("p_2", 20);
  sockets[0].emitMessage(loadContract("websocket/interpretation.status.json"));
  expect(useRoomSession.getState().listeningMode).toBe("original");
  setRoomParticipantVolume("p_2", 175);
  expect(useRoomSession.getState().participantVolumes.p_2).toBe(175);
  sockets[0].emitMessage(
    JSON.stringify({
      type: "interpretation.status",
      data: { state: "recovered", stage: null },
    }),
  );
  expect(useRoomSession.getState().listeningMode).toBe("translated");
  expect(useRoomSession.getState().participantVolumes.p_2).toBe(175);
});

test("통역 장애 중 퇴장한 참여자의 음량은 복구하지 않는다", async () => {
  const { sockets, resolveDetail } = connectWithPendingDetail();
  resolveDetail(loadRoomDetail());
  await Promise.resolve();
  setRoomParticipantVolume("p_2", 20);
  sockets[0].emitMessage(loadContract("websocket/interpretation.status.json"));
  sockets[0].emitMessage(loadContract("websocket/participant.left.json"));
  sockets[0].emitMessage(
    JSON.stringify({
      type: "interpretation.status",
      data: { state: "recovered", stage: null },
    }),
  );
  expect(useRoomSession.getState().participantVolumes).toEqual({});
});

test("인증된 참여자와 조회 응답의 참여자가 다르면 내 설정을 교체하지 않는다", async () => {
  const { resolveDetail } = connectWithPendingDetail();
  resolveDetail({ ...loadRoomDetail(), myParticipantId: "p_2" });
  await Promise.resolve();
  expect(useRoomSession.getState()).toMatchObject({
    myParticipantId: "p_1",
    mySettings: null,
    syncErrorCode: "SYNC_FAILED",
  });
});

test("조회 중 내보내진 경우 응답이 늦게 와도 방을 복원하거나 다시 연결하지 않는다", async () => {
  const { sockets, resolveDetail } = connectWithPendingDetail();
  sockets[0].emitMessage(
    JSON.stringify({
      type: "participant.left",
      data: { participant_id: "p_1", reason: "removed", count: 1 },
    }),
  );
  resolveDetail(loadRoomDetail());
  await Promise.resolve();
  sockets[0].emitClose(4403);
  vi.advanceTimersByTime(5000);
  expect(sockets).toHaveLength(1);
  expect(useRoomSession.getState()).toMatchObject({
    removedByHost: true,
    connectionState: "disconnected",
    room: null,
  });
});

test.each([
  [4400, "INVALID_REQUEST"],
  [4401, "ROOM_TOKEN_INVALID"],
  [4403, "FORBIDDEN"],
] as const)(
  "인증 거부 이벤트가 누락되어도 종료 코드 %i를 안내한다",
  (code, expected) => {
    const { sockets } = connectWithPendingDetail();
    sockets[0].emitClose(code);
    vi.advanceTimersByTime(30000);
    expect(sockets).toHaveLength(1);
    expect(useRoomSession.getState().authErrorCode).toBe(expected);
  },
);

test("다른 탭에서 퇴장하면 종료 코드를 받지 못해도 복원하지 않는다", async () => {
  const { sockets, resolveDetail } = connectWithPendingDetail();
  sockets[0].emitMessage(
    loadContract("websocket/participant.left.json").replace("p_2", "p_1"),
  );
  resolveDetail(loadRoomDetail());
  await Promise.resolve();
  sockets[0].emitClose(1006);
  vi.advanceTimersByTime(30000);
  expect(sockets).toHaveLength(1);
  expect(useRoomSession.getState()).toMatchObject({
    room: null,
    removedByHost: false,
    authErrorCode: "ROOM_TOKEN_INVALID",
  });
});

test("방 조회 실패를 알리고 다시 연결하면 안내를 지운다", async () => {
  const { sockets, resolveDetail } = connectWithPendingDetail();
  resolveDetail({ ...loadRoomDetail(), myParticipantId: "p_2" });
  await Promise.resolve();
  render(<RoomStatusBanner />);
  expect(screen.getByRole("alert").textContent).toContain("최신 방 정보");
  fireEvent.click(screen.getByRole("button", { name: "다시 연결" }));
  await act(async () => {
    sockets[1].emitOpen();
    sockets[1].emitMessage(loadContract("websocket/auth.ok.json"));
  });
  expect(screen.queryByRole("alert")).toBeNull();
});

test("통역 장애와 방 조회 실패가 겹쳐도 원음 안내와 재연결 버튼을 함께 표시한다", async () => {
  const sockets: FakeWebSocket[] = [];
  let rejectDetail!: (error: Error) => void;
  const fetchRoomDetail = vi
    .fn<() => Promise<RoomDetail>>()
    .mockReturnValueOnce(
      new Promise<RoomDetail>((_resolve, reject) => {
        rejectDetail = reject;
      }),
    )
    .mockResolvedValueOnce({
      ...loadRoomDetail(),
      interpretationStatus: { state: "failed", stage: "worker" },
    });
  render(<RoomStatusBanner />);
  await act(async () => {
    connectRoomSession({
      roomId: "r_7",
      roomToken: "token",
      fetchRoomDetail,
      createWebSocket: (url) => {
        const ws = new FakeWebSocket(url);
        sockets.push(ws);
        return ws;
      },
    });
    sockets[0].emitOpen();
    sockets[0].emitMessage(loadContract("websocket/auth.ok.json"));
    sockets[0].emitMessage(
      loadContract("websocket/interpretation.status.json"),
    );
    rejectDetail(new ApiError("INTERNAL_ERROR", 500));
  });
  expect(screen.getByRole("alert").textContent).toContain("최신 방 정보");
  expect(screen.getByRole("alert").textContent).toContain(
    "원음 통화는 계속할 수 있어요",
  );
  expect(useRoomSession.getState().listeningMode).toBe("original");
  fireEvent.click(screen.getByRole("button", { name: "다시 연결" }));
  expect(sockets).toHaveLength(2);
  await act(async () => {
    sockets[1].emitOpen();
    sockets[1].emitMessage(loadContract("websocket/auth.ok.json"));
  });
  expect(fetchRoomDetail).toHaveBeenCalledTimes(2);
  expect(useRoomSession.getState().syncErrorCode).toBeNull();
  expect(screen.getByRole("alert").textContent).toContain(
    "원음 통화는 계속할 수 있어요",
  );
  expect(screen.queryByRole("button", { name: "다시 연결" })).toBeNull();
});

test("인증 시간 초과로 4408이 오면 만료 안내를 지우고 재시도한다", async () => {
  const { sockets } = connectWithPendingDetail();
  sockets[0].emitClose(1006);
  vi.advanceTimersByTime(1000);
  sockets[1].emitOpen();
  sockets[1].emitMessage(loadContract("websocket/auth.error.invalid.json"));
  sockets[1].emitClose(4408);
  expect(useRoomSession.getState().authErrorCode).toBeNull();
  vi.advanceTimersByTime(2000);
  sockets[2].emitOpen();
  sockets[2].emitMessage(loadContract("websocket/auth.ok.json"));
  await Promise.resolve();
  expect(useRoomSession.getState().connectionState).toBe("connected");
});

test("인증과 방 화면이 첫 조회를 공유하고 조회 중 수신한 입장 이벤트를 즉시 한 번만 표시한다", async () => {
  vi.useRealTimers();
  const sockets: FakeWebSocket[] = [];
  vi.stubGlobal(
    "WebSocket",
    class extends FakeWebSocket {
      constructor(url: string) {
        super(url);
        sockets.push(this);
      }
    },
  );
  const response = JSON.parse(loadContract("room/detail.response.json"));
  response.participants = response.participants.slice(0, 1);
  let finish!: (value: Response) => void;
  const request = vi.fn().mockReturnValueOnce(
    new Promise<Response>((resolve) => {
      finish = resolve;
    }),
  );
  vi.stubGlobal("fetch", request);
  const client = new QueryClient();
  const session = {
    roomId: "r_7",
    participantId: "p_1",
    roomToken: "test-token",
    livekitToken: "test-livekit",
  };
  useSession.setState({ current: session });
  function View() {
    const room = useRoom(session);
    return <span>{room?.participants.map((p) => p.id).join(",")}</span>;
  }
  function Root({ show }: { show: boolean }) {
    return (
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <RoomRealtime />
          {show && <View />}
        </MemoryRouter>
      </QueryClientProvider>
    );
  }
  const { rerender } = render(<Root show />);
  const joined = loadContract("websocket/participant.joined.json");
  await Promise.resolve();
  await act(async () => {
    sockets[0].emitOpen();
    sockets[0].emitMessage(loadContract("websocket/auth.ok.json"));
    sockets[0].emitMessage(joined);
    await Promise.resolve();
    finish(Response.json(response));
  });
  await screen.findByText("p_1,p_2");
  act(() => sockets[0].emitMessage(joined));
  expect(Object.keys(useRoomSession.getState().participants)).toHaveLength(2);
  expect(request).toHaveBeenCalledTimes(1);
  expect(request.mock.calls[0][1].credentials).toBe("omit");
  expect(screen.getByText("p_1,p_2")).toBeDefined();
  act(() => useSession.setState({ current: { ...session } }));
  rerender(<Root show={false} />);
  expect(sockets).toHaveLength(1);
  expect(sockets[0].closedWith).toBeNull();
  act(() => useSession.setState({ current: null }));
  expect(sockets[0].closedWith?.code).toBe(1000);
});

test.each([
  [401, "ROOM_TOKEN_INVALID"],
  [403, "FORBIDDEN"],
  [404, "NOT_FOUND"],
] as const)(
  "재연결 후 %i 오류가 나면 초대 코드로 다시 입장할 수 있다",
  async (status, code) => {
    const { session } = await failReconnect(status, code);
    act(() => useSession.setState({ current: { ...session } }));
    fireEvent.click(screen.getByRole("button", { name: "초대 코드 입력" }));
    expect(useSession.getState().current).toBeNull();
  },
);

test("방 조회 실패 후 지연된 참여자 입장이 이전 방의 초대 정보를 다시 표시하지 않는다", async () => {
  const { socket } = await failReconnect(404, "NOT_FOUND");
  act(() =>
    socket.emitMessage(loadContract("websocket/participant.joined.json")),
  );
  await act(() => vi.advanceTimersByTimeAsync(5));
  expect(useRoomSession.getState()).toMatchObject({
    authErrorCode: "NOT_FOUND",
    room: null,
    invite: null,
    participants: {},
  });
  expect(screen.getByRole("alert")).toBeTruthy();
});

async function failReconnect(status: number, code: string) {
  vi.spyOn(roomTerms, "listRoomTerms").mockResolvedValue([]);
  const sockets: FakeWebSocket[] = [];
  vi.stubGlobal(
    "WebSocket",
    class extends FakeWebSocket {
      constructor(url: string) {
        super(url);
        sockets.push(this);
      }
    },
  );
  const detail = JSON.parse(loadContract("room/detail.response.json"));
  detail.participants = detail.participants.slice(0, 1);
  const request = vi
    .fn()
    .mockResolvedValueOnce(Response.json(detail))
    .mockResolvedValueOnce(Response.json({ code }, { status }));
  vi.stubGlobal("fetch", request);
  const client = new QueryClient();
  const session = {
    roomId: "r_7",
    participantId: "p_1",
    roomToken: "test-token",
    livekitToken: "test-livekit",
  };
  useSession.setState({ current: session });
  function Root() {
    const current = useSession((s) => s.current);
    return current && <CurrentRoom session={current} />;
  }
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <RoomRealtime />
        <Root />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  const auth = loadContract("websocket/auth.ok.json");
  await Promise.resolve();
  await act(async () => {
    sockets[0].emitOpen();
    sockets[0].emitMessage(auth);
    await vi.advanceTimersByTimeAsync(5);
    sockets[0].emitClose(1006);
    await vi.advanceTimersByTimeAsync(1000);
    sockets[1].emitOpen();
    sockets[1].emitMessage(auth);
    await vi.advanceTimersByTimeAsync(5);
  });
  expect(request).toHaveBeenCalledTimes(2);
  expect(screen.getByRole("alert")).toBeTruthy();
  return { client, session, socket: sockets[1] };
}

test("다른 사람이 용어를 바꾸거나 연결이 끊겼다 돌아오면 열어 둔 용어집을 다시 읽는다", async () => {
  const sockets: FakeWebSocket[] = [];
  vi.stubGlobal(
    "WebSocket",
    class extends FakeWebSocket {
      constructor(url: string) {
        super(url);
        sockets.push(this);
      }
    },
  );
  const detail = loadContract("room/detail.response.json");
  const request = vi.fn((url: string) =>
    Promise.resolve(
      url.includes("/glossary")
        ? Response.json({ items: [] })
        : new Response(detail),
    ),
  );
  vi.stubGlobal("fetch", request);
  const reads = () =>
    request.mock.calls.filter(([url]) => url.endsWith("/glossary")).length;
  const client = new QueryClient();
  const session = {
    roomId: "r_7",
    participantId: "p_1",
    roomToken: "test-token",
    livekitToken: "test-livekit",
  };
  useSession.setState({ current: session });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <RoomRealtime />
        <RoomGlossary
          session={session}
          speakLang="ko"
          game="pubg"
          map={null}
          host
        />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  const auth = loadContract("websocket/auth.ok.json");
  await Promise.resolve();
  await act(async () => {
    sockets[0].emitOpen();
    sockets[0].emitMessage(auth);
    await vi.advanceTimersByTimeAsync(5);
  });
  expect(reads()).toBe(1);

  await act(async () => {
    sockets[0].emitMessage(loadContract("websocket/glossary.updated.json"));
    await vi.advanceTimersByTimeAsync(5);
  });
  expect(reads()).toBe(2);

  // 용어집을 통째로 불러왔을 때도 다시 읽는다.
  await act(async () => {
    sockets[0].emitMessage(
      loadContract("websocket/glossary.updated.reload.json"),
    );
    await vi.advanceTimersByTimeAsync(5);
  });
  expect(reads()).toBe(3);
  await act(async () => {
    sockets[0].emitClose(1006);
    await vi.advanceTimersByTimeAsync(1000);
    sockets[1].emitOpen();
    sockets[1].emitMessage(auth);
    await vi.advanceTimersByTimeAsync(5);
  });
  expect(reads()).toBe(4);

  // 게임이 바뀌면 숨거나 다시 보이는 용어가 있다.
  const { room } = useRoomSession.getState();
  await act(async () => {
    sockets[1].emitMessage(
      JSON.stringify({
        type: "room.updated",
        data: {
          room: {
            ...JSON.parse(loadContract("room/detail.response.json")).room,
            name: room!.name,
            game: "valorant",
            map: null,
          },
        },
      }),
    );
    await vi.advanceTimersByTimeAsync(5);
  });
  expect(useRoomSession.getState().room?.game).toBe("valorant");
  expect(reads()).toBe(5);
});

test("통역 확인 요청을 한 번만 쌓고, 방이 끝나면 대화 내용을 지운다", async () => {
  const { sockets } = startEntry();
  const reported = loadContract("websocket/utterance.reported.json");
  const texts = () =>
    useRoomSession.getState().utteranceChecks.map((check) => check.sourceText);
  await act(async () => {
    sockets[0].emitOpen();
    sockets[0].emitMessage(loadContract("websocket/auth.ok.json"));
    sockets[0].emitMessage(reported);
    sockets[0].emitMessage(reported);
    await vi.advanceTimersByTimeAsync(5);
  });
  expect(texts()).toEqual(["쟤 개피야"]);

  act(() => closeUtteranceCheck("u_9:zh"));
  act(() => sockets[0].emitMessage(reported));
  expect(texts()).toEqual([]);

  act(() => sockets[0].emitMessage(reported.replace('"u_9"', '"u_10"')));
  expect(texts()).toHaveLength(1);
  disconnectRoomSession();
  expect(texts()).toEqual([]);
});

async function startCommands() {
  const { sockets } = startEntry();
  await act(async () => {
    sockets[0].emitOpen();
    sockets[0].emitMessage(loadContract("websocket/auth.ok.json"));
    await vi.advanceTimersByTimeAsync(5);
  });
  return {
    socket: sockets[0],
    // 첫 메시지는 인증이다.
    results: () =>
      sockets[0].sent.slice(1).map((sent) => JSON.parse(sent) as unknown),
  };
}

test("음성 명령으로 음량을 바꾸고 결과를 돌려주며, 같은 명령은 한 번만 실행한다", async () => {
  const { socket, results } = await startCommands();
  const command = loadContract("websocket/client.command.json");
  const result = JSON.parse(
    loadContract("websocket/client.command_result.json"),
  ) as unknown;
  setRoomParticipantVolume("p_2", 80);

  act(() => {
    socket.emitMessage(command);
    socket.emitMessage(command);
  });

  expect(useRoomSession.getState().participantVolumes.p_2).toBe(40);
  expect(results()).toEqual([result, result]);
});

test("정한 음량으로 맞추는 명령을 실행하고, 방에 없는 사람은 바꾸지 않는다", async () => {
  const { socket, results } = await startCommands();
  const command = loadContract("websocket/client.command.json");
  setRoomParticipantVolume("p_2", 40);

  act(() => {
    socket.emitMessage(
      command.replace('"scale"', '"set"').replace("50", "100"),
    );
    socket.emitMessage(
      command.replace("cmd_2", "cmd_3").replace('"p_2"', '"p_9"'),
    );
  });

  expect(useRoomSession.getState().participantVolumes).toEqual({ p_2: 100 });
  expect(results()).toMatchObject([
    { data: { ok: true, values: { before: 40, after: 100 }, code: null } },
    {
      data: {
        command_id: "cmd_3",
        ok: false,
        values: null,
        code: "NOT_FOUND",
      },
    },
  ]);
});

test("음성 명령으로 음소거하고, 해제하면 원래 음량으로 돌아온다", async () => {
  const { socket, results } = await startCommands();
  const mute = loadContract("websocket/client.command.mute.json");
  setRoomParticipantVolume("p_2", 80);

  act(() => socket.emitMessage(mute));
  expect(useRoomSession.getState().mutedParticipants).toEqual(["p_2"]);

  act(() => {
    // 음량을 바꿔도 음소거는 풀리지 않으므로 그렇다고 함께 알린다.
    socket.emitMessage(loadContract("websocket/client.command.json"));
    socket.emitMessage(mute.replace("cmd_3", "cmd_4").replace("true", "false"));
    socket.emitMessage(
      mute.replace("cmd_3", "cmd_5").replace('"p_2"', '"p_9"'),
    );
  });

  expect(useRoomSession.getState().mutedParticipants).toEqual([]);
  expect(useRoomSession.getState().participantVolumes.p_2).toBe(40);
  expect(results()).toMatchObject([
    { data: { command_id: "cmd_3", ok: true, values: null, code: null } },
    { data: { values: { before: 80, after: 40, muted: true } } },
    { data: { command_id: "cmd_4", ok: true, values: null, code: null } },
    { data: { command_id: "cmd_5", ok: false, code: "NOT_FOUND" } },
  ]);
});

test("음성 명령으로 통역해서 듣는 언어의 원음을 함께 듣고 끈다", async () => {
  const { socket, results } = await startCommands();
  const play = loadContract("websocket/client.command.original.json");
  const volumes = () => roomCall.useRoomCall.getState().originalVolumes;

  act(() => socket.emitMessage(play));
  expect(volumes()).toEqual({ en: 30 });

  act(() =>
    socket.emitMessage(play.replace("cmd_4", "cmd_5").replace("true", "false")),
  );
  expect(volumes()).toEqual({ en: 0 });
  expect(results()).toMatchObject([
    { data: { command_id: "cmd_4", ok: true, values: null, code: null } },
    { data: { command_id: "cmd_5", ok: true, values: null, code: null } },
  ]);
});

test("원음만 듣는 중이면 원음 명령을 실행하지 않고 그렇다고 알린다", async () => {
  const { socket, results } = await startCommands();
  const { useRoomCall } = roomCall;
  useRoomCall.setState({ originalOnly: true, originalVolumes: { en: 40 } });

  act(() =>
    socket.emitMessage(
      loadContract("websocket/client.command.original.json").replace(
        "true",
        "false",
      ),
    ),
  );

  expect(useRoomCall.getState().originalVolumes).toEqual({ en: 40 });
  expect(results()).toMatchObject([
    { data: { ok: false, values: null, code: "INVALID_REQUEST" } },
  ]);
  useRoomCall.setState({ originalOnly: false, originalVolumes: {} });
});

test("결과를 소리로 듣지 않기로 하면 서버에 함께 알린다", async () => {
  const { socket, results } = await startCommands();
  setReadAloud(false);
  try {
    act(() =>
      socket.emitMessage(loadContract("websocket/client.command.json")),
    );
  } finally {
    setReadAloud(true);
  }
  expect(results()).toMatchObject([{ data: { read_aloud: false } }]);
});

test("핑퐁의 질문과 결과를 잠깐 보여 주고, 질문이 끝나면 지운다", async () => {
  const { socket } = await startCommands();
  render(<AgentReplyNotice />);
  const reply = JSON.parse(loadContract("websocket/agent.reply.json")) as {
    data: object;
  };
  const receive = (data: object) =>
    act(() =>
      socket.emitMessage(
        JSON.stringify({ ...reply, data: { ...reply.data, ...data } }),
      ),
    );

  receive({ state: "clarifying", text: "누구 소리를 줄일까요?", values: null });
  expect(screen.getByRole("status").textContent).toBe("누구 소리를 줄일까요?");
  receive({ command_id: "cmd_1", state: "cancelled", text: null });
  expect(screen.getByRole("status").textContent).toBe("누구 소리를 줄일까요?");
  receive({ state: "cancelled", code: "CONFIRM_EXPIRED", text: null });
  expect(screen.getByRole("status").textContent).toBe("");

  receive({});
  expect(screen.getByRole("status").textContent).toBe("Jake 소리를 줄였어요.");
  act(() => vi.advanceTimersByTime(6000));
  expect(screen.getByRole("status").textContent).toBe("");
});

test("말로 바꾸려는 용어를 보여 주고, 화면에서 답하면 한 번만 보낸다", async () => {
  const { socket } = await startCommands();
  render(<AgentReplyNotice />);
  const request = JSON.parse(
    loadContract("websocket/agent.confirm_request.json"),
  ) as { data: { values: object } };
  const ask = (translations?: null) =>
    act(() =>
      socket.emitMessage(
        JSON.stringify({
          ...request,
          data: {
            ...request.data,
            values: {
              ...request.data.values,
              ...(translations === null && { translations }),
            },
          },
        }),
      ),
    );
  const card = () => screen.queryByRole("region", { name: "용어 바꾸기 확인" });
  const answers = () =>
    socket.sent
      .map((raw) => JSON.parse(raw) as { type: string })
      .filter(({ type }) => type === "agent.confirm");

  act(() =>
    socket.emitMessage(
      loadContract("websocket/agent.reply.term.json").replace("cmd_3", "cmd_2"),
    ),
  );
  ask(null);
  expect(card()?.textContent).toContain("번역을 만들고 있어요.");
  // 앞 명령의 답이 질문과 함께 보이지 않는다.
  expect(screen.queryByText("이제 눕혔다를 기절로 통역할게요.")).toBeNull();
  ask();
  expect(card()?.textContent).toContain("knocked");
  fireEvent.click(screen.getByRole("button", { name: "이 방에서 쓰기" }));
  expect(answers()).toEqual([
    JSON.parse(loadContract("websocket/agent.confirm.json")),
  ]);
  // 늦게 다시 온 질문이 답을 또 받지 않는다.
  ask();
  fireEvent.click(screen.getByRole("button", { name: "그대로 두기" }));
  expect(answers()).toHaveLength(1);

  act(() =>
    socket.emitMessage(loadContract("websocket/agent.reply.term.json")),
  );
  expect(card()).toBeNull();
  expect(screen.getByRole("status").textContent).toBe(
    "이제 눕혔다를 기절로 통역할게요.",
  );
});

test("답하지 않아 질문이 끝나면 확인 창을 닫는다", async () => {
  const { socket } = await startCommands();
  render(<AgentReplyNotice />);
  const translated = loadContract("websocket/agent.confirm_request.json");
  const message = JSON.parse(translated) as { data: { values: object } };
  message.data.values = { ...message.data.values, translations: null };
  const request = JSON.stringify(message);
  act(() => socket.emitMessage(request));
  const ended = {
    type: "agent.reply",
    data: {
      command_id: "cmd_3",
      state: "cancelled",
      name: "upsert_room_glossary",
      values: null,
      code: "CONFIRM_EXPIRED",
      text: null,
    },
  };
  act(() => socket.emitMessage(JSON.stringify(ended)));
  expect(screen.queryByRole("region")).toBeNull();
  // 끝난 질문의 번역이 늦게 와도 다시 띄우지 않는다.
  act(() => socket.emitMessage(translated));
  expect(screen.queryByRole("region")).toBeNull();

  act(() => socket.emitMessage(request.replace("cmd_3", "cmd_5")));
  expect(screen.getByRole("region")).toBeTruthy();
  act(() => socket.emitMessage(translated));
  expect(screen.getByRole("region").textContent).not.toContain("knocked");
  // 글로 물은 질문은 서버가 60초 동안 기다리므로 그 전에 숨기지 않는다.
  act(() => vi.advanceTimersByTime(60000));
  expect(screen.getByRole("region")).toBeTruthy();
  act(() => vi.advanceTimersByTime(2000));
  expect(screen.queryByRole("region")).toBeNull();
});

test("다시 연결하는 중에 누른 답은 보낸 것으로 치지 않는다", async () => {
  const { socket } = await startCommands();
  render(<AgentReplyNotice />);
  const message = JSON.parse(
    loadContract("websocket/agent.confirm_request.json"),
  ) as { data: { values: object } };
  message.data.values = { ...message.data.values, translations: null };
  act(() => socket.emitMessage(JSON.stringify(message)));

  act(() => socket.onclose?.(new CloseEvent("close")));
  const yes = screen.getByRole<HTMLButtonElement>("button", {
    name: "이 방에서 쓰기",
  });
  fireEvent.click(yes);

  expect(yes.disabled).toBe(false);
  expect(socket.sent.join()).not.toContain("agent.confirm");
});

function startEntry(
  fetchRoomDetail: FetchRoomDetail = vi.fn(async () => loadRoomDetail()),
) {
  const sockets: FakeWebSocket[] = [];
  connectRoomSession({
    roomId: "r_7",
    participantId: "p_1",
    roomToken: "test",
    fetchRoomDetail,
    createWebSocket: (url) => {
      const ws = new FakeWebSocket(url);
      sockets.push(ws);
      return ws;
    },
  });
  return { sockets, fetchRoomDetail };
}

async function startLeave(target?: Parameters<typeof leaveRoomSession>[1]) {
  const session = {
    roomId: "r_7",
    participantId: "p_1",
    roomToken: "test",
    livekitToken: "media",
  };
  useSession.setState({ current: session });
  const { sockets } = startEntry();
  const socket = sockets[0];
  socket.emitOpen();
  socket.emitMessage(loadContract("websocket/auth.ok.json"));
  await Promise.resolve();
  let finish!: (response: Response | Promise<Response>) => void;
  const request = vi.fn().mockReturnValueOnce(
    new Promise<Response>((resolve) => {
      finish = resolve;
    }),
  );
  vi.stubGlobal("fetch", request);
  const pending = leaveRoomSession(session, target);
  return { session, socket, finish, request, pending };
}

test.each(["퇴장 알림", "204 응답"])(
  "%s이 먼저 와도 중복 퇴장 요청을 막고 연결을 한 번만 닫는다",
  async (first) => {
    const { session, socket, finish, request, pending } = await startLeave();
    const close = vi.spyOn(socket, "close");
    await leaveRoomSession(session);
    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith("/api/v1/rooms/r_7/participants/me", {
      method: "DELETE",
      headers: { Authorization: "Bearer test" },
      credentials: "omit",
      signal: expect.anything(),
    });
    const left = loadContract("websocket/participant.left.json").replace(
      "p_2",
      "p_1",
    );
    if (first === "퇴장 알림") socket.emitMessage(left);
    finish(new Response(null, { status: 204 }));
    await pending;
    if (first === "204 응답") socket.emitMessage(left);
    expect(close).toHaveBeenCalledTimes(1);
    expect(useRoomSession.getState()).toMatchObject({
      connectionState: "disconnected",
      left: true,
      leaving: false,
      invite: null,
      participants: {},
    });
  },
);

const destination = {
  originKey: "board",
  code: "public-link",
  partySearch: { game: "pubg", lang: "ko", serverId: "s_1" },
};

test.each(["left", "removed", "response", "failed"])(
  "파티 전환은 본인 퇴장이 확인될 때만 다음 입장 정보를 유지한다 (%s)",
  async (reason) => {
    const { socket, finish, pending } = await startLeave(destination);
    if (reason === "left" || reason === "removed") {
      const event = JSON.parse(loadContract("websocket/participant.left.json"));
      socket.emitMessage(
        JSON.stringify({
          ...event,
          data: { ...event.data, participant_id: "p_1", reason },
        }),
      );
    }
    finish(
      reason === "failed"
        ? Response.json({ code: "INTERNAL_ERROR" }, { status: 500 })
        : new Response(null, { status: 204 }),
    );
    await pending;
    expect(useRoomSession.getState().afterLeave).toEqual(
      reason === "response" || reason === "left" ? destination : null,
    );
  },
);

test("일시적인 퇴장 실패 시 방을 유지하고 직접 다시 시도할 수 있다", async () => {
  const { session, socket, finish, request, pending } = await startLeave();
  finish(Response.json({ code: "INTERNAL_ERROR" }, { status: 500 }));
  await pending;
  expect(useRoomSession.getState()).toMatchObject({
    leaving: false,
    leaveError: expect.any(String),
    connectionState: "connected",
    invite: loadRoomDetail().invite,
  });
  expect(socket.closedWith).toBeNull();
  request.mockResolvedValueOnce(new Response(null, { status: 204 }));
  await leaveRoomSession(session);
  expect(request).toHaveBeenCalledTimes(2);
  expect(useRoomSession.getState().left).toBe(true);
});

test("무효인 방 토큰으로 퇴장이 거절되면 퇴장 성공과 구분해 재입장을 안내한다", async () => {
  const { finish, pending } = await startLeave();
  finish(Response.json({ code: "ROOM_TOKEN_INVALID" }, { status: 401 }));
  await pending;
  expect(useRoomSession.getState()).toMatchObject({
    authErrorCode: "ROOM_TOKEN_INVALID",
    connectionState: "disconnected",
    left: false,
    leaving: false,
    invite: null,
  });
});

test("이전 퇴장 응답이 늦어도 교체된 세션은 종료하지 않는다", async () => {
  const { finish, pending } = await startLeave();
  const { sockets } = startEntry();
  sockets[0].emitOpen();
  sockets[0].emitMessage(loadContract("websocket/auth.ok.json"));
  finish(new Response(null, { status: 204 }));
  await pending;
  expect(sockets[0].closedWith).toBeNull();
  expect(useRoomSession.getState()).toMatchObject({
    connectionState: "connected",
    left: false,
    invite: loadRoomDetail().invite,
  });
});

test("방장 승계 때만 초대 정보를 다시 조회하고 권한을 잃으면 지운다", async () => {
  const { sockets, fetchRoomDetail } = startEntry();
  const socket = sockets[0];
  socket.emitOpen();
  socket.emitMessage(loadContract("websocket/auth.ok.json"));
  await Promise.resolve();
  const updated = loadContract("websocket/room.updated.json");
  socket.emitMessage(updated);
  expect(useRoomSession.getState().invite).toBeNull();
  expect(fetchRoomDetail).toHaveBeenCalledTimes(1);
  const promotion = updated.replace("p_2", "p_1");
  socket.emitMessage(promotion);
  socket.emitMessage(promotion);
  await Promise.resolve();
  expect(fetchRoomDetail).toHaveBeenCalledTimes(2);
  expect(useRoomSession.getState().invite).toEqual(loadRoomDetail().invite);
});

test.each(["조회 중", "조회 후"])(
  "연속 승계에서 %s에 방장이 나가면 퇴장 알림만으로 새 방장을 찾고 이전 승계 알림을 무시한다",
  async (timing) => {
    const detail = loadRoomDetail();
    const first = {
      ...detail.participants[0],
      participantId: "p_3",
      number: 3,
    };
    const read = vi
      .fn<FetchRoomDetail>()
      .mockResolvedValueOnce({
        ...detail,
        room: { ...detail.room, hostParticipantId: first.participantId },
        participants: [...detail.participants, first],
        invite: null,
      })
      .mockResolvedValueOnce({
        ...detail,
        room: { ...detail.room, hostParticipantId: "p_2" },
        invite: null,
      })
      .mockResolvedValue({
        ...detail,
        participants: [detail.participants[0]],
      });
    const { sockets } = startEntry(read);
    const socket = sockets[0];
    socket.emitOpen();
    socket.emitMessage(loadContract("websocket/auth.ok.json"));
    await Promise.resolve();
    const left = loadContract("websocket/participant.left.json");
    const firstLeft = JSON.parse(left);
    firstLeft.data.participant_id = first.participantId;
    firstLeft.data.count = 2;
    socket.emitMessage(JSON.stringify(firstLeft));
    expect(read).toHaveBeenCalledTimes(2);
    if (timing === "조회 후") await Promise.resolve();
    socket.emitMessage(left);
    const delayed = loadContract("websocket/room.updated.json");
    socket.emitMessage(delayed);
    await vi.advanceTimersByTimeAsync(0);
    socket.emitMessage(delayed);
    expect(read).toHaveBeenCalledTimes(3);
    const state = useRoomSession.getState();
    expect(Object.keys(state.participants)).toEqual(["p_1"]);
    expect(state.room?.hostParticipantId).toBe("p_1");
    expect(state.invite).toEqual(detail.invite);
  },
);

test.each([
  ["본문 전송 중단", new TypeError("terminated")],
  ["본문 수신 시간 초과", new DOMException("timeout", "TimeoutError")],
  ["본문 수신 중단", new DOMException("aborted", "AbortError")],
] as const)("200 응답의 %s 후 5초 뒤 방을 다시 조회한다", async (_, error) => {
  const broken = new ReadableStream({
    start(controller) {
      controller.error(error);
    },
  });
  const request = vi
    .fn()
    .mockResolvedValueOnce(new Response(broken))
    .mockResolvedValueOnce(
      new Response(loadContract("room/detail.response.json")),
    );
  vi.stubGlobal("fetch", request);
  const { sockets } = startEntry(defaultRoomApi.fetchRoomDetail);
  sockets[0].emitOpen();
  sockets[0].emitMessage(loadContract("websocket/auth.ok.json"));
  await vi.advanceTimersByTimeAsync(4999);
  expect(request).toHaveBeenCalledTimes(1);
  expect(useRoomSession.getState().syncErrorCode).toBeTruthy();
  await vi.advanceTimersByTimeAsync(1);
  expect(request).toHaveBeenCalledTimes(2);
  expect(useRoomSession.getState().room).not.toBeNull();
  expect(useRoomSession.getState().syncErrorCode).toBeNull();
});

test.each(["{", "{}"])(
  "수신을 마친 잘못된 JSON이나 방 형식은 재시도하지 않는다 (%s)",
  async (body) => {
    const request = vi.fn(async () => new Response(body));
    vi.stubGlobal("fetch", request);
    const { sockets } = startEntry(defaultRoomApi.fetchRoomDetail);
    sockets[0].emitOpen();
    sockets[0].emitMessage(loadContract("websocket/auth.ok.json"));
    await vi.advanceTimersByTimeAsync(10000);
    expect(request).toHaveBeenCalledTimes(1);
    expect(useRoomSession.getState().syncErrorCode).toBe("INVALID_RESPONSE");
  },
);

test.each(["입장", "재연결"])(
  "%s 직후 방 조회가 실패하면 마지막 명단을 유지하고 복구될 때까지만 5초마다 조회한다",
  async (phase) => {
    const detail = loadRoomDetail();
    const request = vi.fn(async () => detail);
    const reconnect = phase === "재연결";
    if (reconnect)
      request.mockResolvedValueOnce({
        ...detail,
        participants: detail.participants.slice(0, 1),
      });
    request
      .mockRejectedValueOnce(new ApiError("INTERNAL_ERROR", 500))
      .mockRejectedValueOnce(new TypeError("offline"));
    const { sockets } = startEntry(request);
    const authenticate = async (socket: FakeWebSocket) => {
      socket.emitOpen();
      socket.emitMessage(loadContract("websocket/auth.ok.json"));
      await vi.advanceTimersByTimeAsync(0);
    };
    await authenticate(sockets[0]);
    if (reconnect) {
      sockets[0].emitClose(1006);
      await vi.advanceTimersByTimeAsync(1000);
      await authenticate(sockets[1]);
    }
    const attempts = reconnect ? 2 : 1;
    const last = useRoomSession.getState();
    expect(last.syncErrorCode).toBe("INTERNAL_ERROR");
    expect(Object.keys(last.participants)).toHaveLength(reconnect ? 1 : 0);
    await vi.advanceTimersByTimeAsync(4999);
    expect(request).toHaveBeenCalledTimes(attempts);
    await vi.advanceTimersByTimeAsync(1);
    expect(request).toHaveBeenCalledTimes(attempts + 1);
    expect(useRoomSession.getState().participants).toBe(last.participants);
    expect(useRoomSession.getState().invite).toBe(last.invite);
    await vi.advanceTimersByTimeAsync(5000);
    expect(useRoomSession.getState().syncErrorCode).toBeNull();
    expect(Object.keys(useRoomSession.getState().participants)).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(30000);
    expect(request).toHaveBeenCalledTimes(attempts + 2);
    expect(sockets).toHaveLength(attempts);
  },
);

test.each(["수동 확인", "퇴장", "세션 교체"])(
  "방 조회 재시도 대기 중 %s 후 이전 예약이 실행되지 않는다",
  async (action) => {
    const request = vi
      .fn(async () => loadRoomDetail())
      .mockRejectedValueOnce(new ApiError("SERVICE_UNAVAILABLE", 503));
    const { sockets } = startEntry(request);
    sockets[0].emitOpen();
    sockets[0].emitMessage(loadContract("websocket/auth.ok.json"));
    await vi.advanceTimersByTimeAsync(1000);
    if (action === "수동 확인") await refreshRoomSession();
    else if (action === "퇴장") disconnectRoomSession();
    else {
      const next = startEntry();
      next.sockets[0].emitOpen();
      next.sockets[0].emitMessage(loadContract("websocket/auth.ok.json"));
    }
    await vi.advanceTimersByTimeAsync(30000);
    expect(request).toHaveBeenCalledTimes(action === "수동 확인" ? 2 : 1);
    expect(useRoomSession.getState().syncErrorCode).toBeNull();
  },
);

test("재시도 전에 소켓이 다시 연결되면 새 조회만 기다리고 성공한 뒤 안내를 지운다", async () => {
  let resolve!: (detail: RoomDetail) => void;
  const pending = new Promise<RoomDetail>((done) => {
    resolve = done;
  });
  const request = vi
    .fn(async () => loadRoomDetail())
    .mockRejectedValueOnce(new ApiError("INTERNAL_ERROR", 500))
    .mockReturnValueOnce(pending);
  const { sockets } = startEntry(request);
  const auth = loadContract("websocket/auth.ok.json");
  sockets[0].emitOpen();
  sockets[0].emitMessage(auth);
  await vi.advanceTimersByTimeAsync(0);
  sockets[0].emitClose(1006);
  await vi.advanceTimersByTimeAsync(1000);
  sockets[1].emitOpen();
  sockets[1].emitMessage(auth);
  await vi.advanceTimersByTimeAsync(5000);
  expect(request).toHaveBeenCalledTimes(2);
  expect(useRoomSession.getState().syncErrorCode).toBe("INTERNAL_ERROR");
  resolve(loadRoomDetail());
  await vi.advanceTimersByTimeAsync(0);
  expect(useRoomSession.getState().syncErrorCode).toBeNull();
});

test.each([401, 403, 404])(
  "자동 재조회에서 HTTP %i 응답을 받으면 명단과 초대를 숨기고 재시도를 중단한다",
  async (status) => {
    const request = vi
      .fn(async () => loadRoomDetail())
      .mockResolvedValueOnce(loadRoomDetail())
      .mockRejectedValueOnce(new ApiError("INTERNAL_ERROR", 500))
      .mockRejectedValueOnce(new ApiError("INVALID_RESPONSE", status));
    const { sockets } = startEntry(request);
    sockets[0].emitOpen();
    sockets[0].emitMessage(loadContract("websocket/auth.ok.json"));
    await vi.advanceTimersByTimeAsync(0);
    await refreshRoomSession();
    await vi.advanceTimersByTimeAsync(35000);
    expect(request).toHaveBeenCalledTimes(3);
    expect(sockets).toHaveLength(1);
    expect(useRoomSession.getState()).toMatchObject({
      connectionState: "disconnected",
      participants: {},
      room: null,
      invite: null,
    });
  },
);

test("첫 연결에 실패해도 기본 화면은 한 번만 열고 인증이 되면 최신 상태를 다시 읽는다", async () => {
  const { sockets, fetchRoomDetail } = startEntry();
  sockets[0].emitClose(1006);
  await Promise.resolve();
  expect(useRoomSession.getState().room).not.toBeNull();
  vi.advanceTimersByTime(1000);
  sockets[1].emitClose(1006);
  vi.advanceTimersByTime(2000);
  expect(fetchRoomDetail).toHaveBeenCalledTimes(1);
  sockets[2].emitOpen();
  sockets[2].emitMessage(loadContract("websocket/auth.ok.json"));
  await Promise.resolve();
  expect(fetchRoomDetail).toHaveBeenCalledTimes(2);
  expect(useRoomSession.getState().connectionState).toBe("connected");
});

test.each(["소켓", "상세 조회"])(
  "입장한 참여자와 %s 결과가 다르면 세션을 닫고 설정과 초대를 지운다",
  async (target) => {
    const { sockets, fetchRoomDetail } = startEntry(
      vi.fn(async () => ({ ...loadRoomDetail(), myParticipantId: "p_2" })),
    );
    sockets[0].emitOpen();
    const auth = loadContract("websocket/auth.ok.json");
    sockets[0].emitMessage(
      target === "소켓" ? auth.replace("p_1", "p_2") : auth,
    );
    await Promise.resolve();
    vi.advanceTimersByTime(30000);
    expect(fetchRoomDetail).toHaveBeenCalledTimes(target === "소켓" ? 0 : 1);
    expect(sockets).toHaveLength(1);
    expect(useRoomSession.getState()).toMatchObject({
      connectionState: "disconnected",
      room: null,
      invite: null,
      mySettings: null,
      authErrorCode: "FORBIDDEN",
    });
  },
);

test("중복 입장은 한 명으로 유지하고 인원수가 맞지 않으면 재조회 한 번으로 누락을 복원한다", async () => {
  const { sockets, fetchRoomDetail } = startEntry();
  sockets[0].emitOpen();
  sockets[0].emitMessage(loadContract("websocket/auth.ok.json"));
  await Promise.resolve();
  const joined = loadContract("websocket/participant.joined.json");
  sockets[0].emitMessage(joined);
  expect(fetchRoomDetail).toHaveBeenCalledTimes(1);
  expect(Object.keys(useRoomSession.getState().participants)).toHaveLength(2);
  const missing = JSON.parse(joined);
  missing.data.count = 3;
  sockets[0].emitMessage(JSON.stringify(missing));
  await Promise.resolve();
  expect(fetchRoomDetail).toHaveBeenCalledTimes(2);
});

test("교체된 참여자 번호로 늦은 퇴장이 와도 새 참여자의 상태를 유지한다", async () => {
  const { sockets } = startEntry();
  sockets[0].emitOpen();
  sockets[0].emitMessage(loadContract("websocket/auth.ok.json"));
  await Promise.resolve();
  const joined = JSON.parse(loadContract("websocket/participant.joined.json"));
  joined.data.participant.participant_id = "p_new";
  joined.data.count = 3;
  sockets[0].emitMessage(JSON.stringify(joined));
  const left = JSON.parse(loadContract("websocket/participant.left.json"));
  left.data.count = 2;
  sockets[0].emitMessage(JSON.stringify(left));
  expect(Object.keys(useRoomSession.getState().participants)).toEqual([
    "p_1",
    "p_new",
  ]);
});

test("내보낸 사람의 늦은 언어 변경 알림은 명단에 되살리지 않고 다시 조회한다", async () => {
  const { sockets, fetchRoomDetail } = startEntry();
  sockets[0].emitOpen();
  sockets[0].emitMessage(loadContract("websocket/auth.ok.json"));
  await Promise.resolve();
  const left = JSON.parse(loadContract("websocket/participant.left.json"));
  left.data.count = 1;
  sockets[0].emitMessage(JSON.stringify(left));
  const updated = JSON.parse(
    loadContract("websocket/participant.updated.json"),
  );
  updated.data.participant.participant_id = left.data.participant_id;
  updated.data.count = 2;
  sockets[0].emitMessage(JSON.stringify(updated));
  expect(Object.keys(useRoomSession.getState().participants)).toEqual(["p_1"]);
  expect(fetchRoomDetail).toHaveBeenCalledTimes(2);
});

function enterWithToken() {
  const session = {
    roomId: "r_7",
    participantId: "p_2",
    roomToken: "test",
    livekitToken: "media",
  };
  const entry = {
    session,
    receiptId: undefined,
    termsAccepted: true as const,
    nickname: "Emma",
    speakLang: "en" as const,
    listenLang: "ko" as const,
    consent: { aiProcessing: true, voiceEnrollment: false, transcript: false },
  };
  useSession.setState({ current: { ...session, entry, entryCode: "123456" } });
  return entry;
}

test("로그인 화면 숫자 코드 입장 후 통화 인원과 명단에 초기 조회와 새 입장을 반영한다", async () => {
  const previous = read();
  try {
    const entry = enterWithToken();
    const detail = {
      ...loadRoomDetail(),
      myParticipantId: "p_2",
      invite: null,
    };
    const route = enterInvitedRoom(entry, {
      name: detail.room.name,
      capacity: 4,
      participants: 1,
      code: "123456",
    });
    const ws = new FakeWebSocket("test");
    connectRoomSession({
      ...entry.session,
      createWebSocket: () => ws,
      fetchRoomDetail: async () => detail,
    });
    ws.emitOpen();
    ws.emitMessage(
      JSON.stringify({
        type: "auth.ok",
        data: { room_id: "r_7", participant_id: "p_2" },
      }),
    );
    await Promise.resolve();
    const view = render(
      <MemoryRouter initialEntries={["/screens/" + route]}>
        <CallHeader />
        <Participants />
      </MemoryRouter>,
    );
    expect(view.container.querySelector("h1")?.textContent).toBe(
      detail.room.name,
    );
    expect(Object.keys(useRoomSession.getState().participants)).toHaveLength(2);
    expect
      .soft(view.container.querySelector(".sy-total")?.textContent)
      .toEqual("2");
    expect
      .soft(view.container.querySelector(".sy-people")?.textContent)
      .toContain("민수");
    act(() =>
      ws.emitMessage(
        JSON.stringify({
          type: "participant.joined",
          data: {
            participant: {
              participant_id: "p_3",
              number: 3,
              nickname: "Bob",
              speak_lang: "en",
            },
            count: 3,
          },
        }),
      ),
    );
    expect(Object.keys(useRoomSession.getState().participants)).toHaveLength(3);
    expect
      .soft(view.container.querySelector(".sy-total")?.textContent)
      .toEqual("3");
    expect
      .soft(view.container.querySelector(".sy-people")?.textContent)
      .toContain("Bob");
  } finally {
    useDemo.setState(previous, true);
  }
});

test("첫 인증 응답과 연결 종료 통지가 모두 지연되면 방 상세를 조회한다", async () => {
  const { sockets, fetchRoomDetail } = startEntry();
  sockets[0].emitOpen();
  await vi.advanceTimersByTimeAsync(10000);
  expect(fetchRoomDetail).toHaveBeenCalledTimes(1);
  expect(sockets[0].closedWith?.reason).toBe("auth_timeout");
  await vi.advanceTimersByTimeAsync(1000);
  sockets[1].emitOpen();
  sockets[1].emitMessage(loadContract("websocket/auth.ok.json"));
  await vi.advanceTimersByTimeAsync(60000);
  expect(fetchRoomDetail).toHaveBeenCalledTimes(2);
  expect(sockets).toHaveLength(2);
  expect(useRoomSession.getState().connectionState).toBe("connected");
});

test("인증 대기 중 방을 떠나면 시간 초과로 조회하거나 다시 연결하지 않는다", async () => {
  const { sockets, fetchRoomDetail } = startEntry();
  disconnectRoomSession();
  await vi.advanceTimersByTimeAsync(60000);
  expect(fetchRoomDetail).not.toHaveBeenCalled();
  expect(sockets).toHaveLength(1);
  expect(useRoomSession.getState().connectionState).toBe("idle");
});

test.each([
  ["NOT_FOUND", "방 화면"],
  ["ROOM_TOKEN_INVALID", "방 화면"],
  ["FORBIDDEN", "방 화면"],
  ["NOT_FOUND", "통화 화면"],
])(
  "숫자 초대 후 %s로 종료되면 %s에서 다시 입장할 수 있다",
  async (authErrorCode, screenName) => {
    const previous = read();
    try {
      const entry = enterWithToken();
      const inRoom = screenName === "방 화면";
      const route = inRoom
        ? "/rooms/current"
        : "/screens/" +
          enterInvitedRoom(entry, {
            name: "통화방",
            capacity: 4,
            participants: 1,
            code: "123456",
          });
      const room = read().current;
      vi.stubGlobal("WebSocket", FakeWebSocket);
      render(
        <QueryClientProvider client={new QueryClient()}>
          <MemoryRouter initialEntries={[route]}>
            <RoomRealtime />
            <Routes>
              <Route path="/screens/code" element={<CodeScreen />} />
              <Route path="*" element={<RoomStatusBanner />} />
            </Routes>
          </MemoryRouter>
        </QueryClientProvider>,
      );
      await act(async () => {
        await Promise.resolve();
        useRoomSession.setState({ connectionState: "reconnecting" });
      });
      expect(read().current).toBe(room);
      expect(useSession.getState().current?.entry).toBe(entry);
      act(() =>
        useRoomSession.setState({
          connectionState: "disconnected",
          authErrorCode,
        }),
      );
      expect(screen.getByRole("alert").textContent).toContain("새 초대 코드");
      expect(screen.getByLabelText("초대 코드")).toBeTruthy();
      expect(useSession.getState().current).toBeNull();
      expect(read().invitedCall).toBeNull();
      if (inRoom) {
        expect(read().current).toBe(previous.current);
        expect(read().rooms).toBe(previous.rooms);
      } else {
        expect(read().current).toBeNull();
        expect(read().rooms.some((r) => r.id === room)).toBe(false);
      }
    } finally {
      useDemo.setState(previous, true);
    }
  },
);

test.each(["none", "no_session", "ready"])(
  "퇴장 응답 유실 후 현재 상태가 %s면 실제 참여가 없을 때만 퇴장을 확정한다",
  async (state) => {
    const { request, finish, pending, socket } = await startLeave();
    const current = JSON.parse(loadContract("room/current.response.json"));
    request.mockResolvedValueOnce(
      Response.json(state === "ready" ? { ...current, state } : { state }),
    );
    finish(Promise.reject(new TypeError("network")));
    await pending;
    expect(request).toHaveBeenCalledTimes(2);
    expect(request).toHaveBeenLastCalledWith(
      "/api/v1/room-sessions/current",
      expect.objectContaining({ method: "GET", credentials: "include" }),
    );
    const result = useRoomSession.getState();
    expect(result.left).toBe(state === "none");
    if (state !== "none") {
      expect(result.leaveError).toBeTruthy();
      expect(socket.closedWith).toBeNull();
    }
  },
);

test("음성 채널 첫 입장에는 복귀 토큰을 넘기지 않고 자동 연결을 한 번만 시작한다", async () => {
  vi.useRealTimers();
  const sockets: FakeWebSocket[] = [];
  vi.stubGlobal(
    "WebSocket",
    class extends FakeWebSocket {
      constructor(url: string) {
        super(url);
        sockets.push(this);
      }
    },
  );
  const response = JSON.parse(loadContract("room/detail.response.json"));
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(response)));
  const join = vi.spyOn(roomCall, "joinRoomCall").mockResolvedValue();
  roomCall.useRoomCall.setState({ callAttempted: false });
  const session = {
    roomId: "r_7",
    participantId: "p_1",
    roomToken: "test-token",
    livekitToken: "entry-token",
  };
  useSession.setState({
    current: {
      ...session,
      freshVoice: true,
      entry: {
        consent: {
          aiProcessing: true,
          voiceEnrollment: false,
          transcript: false,
        },
        session,
      },
    },
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <RoomRealtime />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  await act(async () => {
    await Promise.resolve();
    sockets[0].emitOpen();
    sockets[0].emitMessage(loadContract("websocket/auth.ok.json"));
  });
  await vi.waitFor(() => expect(join).toHaveBeenCalledTimes(1));
  expect(join.mock.calls[0]).toHaveLength(2);
  expect(useSession.getState().current?.freshVoice).toBeUndefined();
  await act(async () =>
    useSession.setState({ current: { ...useSession.getState().current! } }),
  );
  expect(join).toHaveBeenCalledTimes(1);
});
