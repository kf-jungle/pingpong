import { apiOrigin } from "../../shared/api/session";
import { parseRoomWsEvent, type RoomWsEvent } from "./roomSchemas";

export type RoomSocketConnectionState =
  | "idle"
  | "connecting"
  | "authenticating"
  | "connected"
  | "reconnecting"
  | "disconnected";

/** 브라우저 WebSocket과 테스트용 모의 소켓이 함께 만족하는 최소 인터페이스. */
export type WebSocketLike = {
  readonly readyState: number;
  send(data: string): void;
  close(code?: number, reason?: string): void;
  onopen: ((event: Event) => void) | null;
  onmessage: ((event: MessageEvent) => void) | null;
  onerror: ((event: Event) => void) | null;
  onclose: ((event: CloseEvent) => void) | null;
};

export type WebSocketFactory = (url: string) => WebSocketLike;

// 서버의 기본 인증 제한(5초) 뒤에도 연결·인증 결과나 종료 통지가 없으면 클라이언트가 복구한다.
const AUTH_TIMEOUT_MS = 10000;
const DEFAULT_RECONNECT_DELAYS_MS = [1000, 2000, 4000, 8000, 15000] as const;
const TERMINAL_CLOSE_CODES = new Map([
  [4400, "INVALID_REQUEST"],
  [4401, "ROOM_TOKEN_INVALID"],
  [4403, "FORBIDDEN"],
]);
const TERMINAL_AUTH_ERROR_CODES = new Set([
  "ROOM_TOKEN_INVALID",
  "FORBIDDEN",
  "INVALID_REQUEST",
]);

export type RoomSocketOptions = {
  roomId: string;
  roomToken: string;
  wsBaseUrl?: string;
  createWebSocket?: WebSocketFactory;
  reconnectDelaysMs?: readonly number[];
  onStateChange: (state: RoomSocketConnectionState) => void;
  onAuthenticated: (
    auth: { roomId: string; participantId: string },
    isReconnect: boolean,
  ) => void;
  onEvent: (event: RoomWsEvent) => void;
  onAuthError: (code: string, message: string) => void;
};

export type RoomSocketHandle = {
  connect(): void;
  /** 인증된 연결로 이벤트를 보낸다. 끊겨 있으면 버린다. */
  /** 인증을 마친 연결로 보냈으면 true */
  send(type: string, data: object): boolean;
  reconnectNow(): void;
  disconnect(): void;
};

export function buildRoomWsUrl(roomId: string, wsBaseUrl?: string): string {
  const path = `/ws/rooms/${encodeURIComponent(roomId)}`;
  if (wsBaseUrl) {
    return wsBaseUrl.replace(/\/$/, "") + path;
  }
  const origin = apiOrigin() || window.location.origin;
  return origin.replace(/^http/, "ws") + path;
}

export function createRoomSocket(options: RoomSocketOptions): RoomSocketHandle {
  const {
    roomId,
    roomToken,
    wsBaseUrl,
    createWebSocket = (url) => new WebSocket(url),
    reconnectDelaysMs = DEFAULT_RECONNECT_DELAYS_MS,
    onStateChange,
    onAuthenticated,
    onEvent,
    onAuthError,
  } = options;

  let socket: WebSocketLike | null = null;
  let authenticated: WebSocketLike | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let authTimer: ReturnType<typeof setTimeout> | null = null;
  let reconnectAttempt = 0;
  let hasConnectedOnce = false;
  let closedByClient = false;
  let terminalRejection = false;

  function clearReconnectTimer() {
    if (reconnectTimer !== null) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
  }

  function clearAuthTimer() {
    if (authTimer !== null) clearTimeout(authTimer);
    authTimer = null;
  }

  function detachSocket(target: WebSocketLike | null) {
    if (!target) return;
    clearAuthTimer();
    target.onopen = null;
    target.onmessage = null;
    target.onerror = null;
    target.onclose = null;
  }

  function scheduleReconnect() {
    if (closedByClient || terminalRejection) return;
    clearReconnectTimer();
    const delays = reconnectDelaysMs.length
      ? reconnectDelaysMs
      : DEFAULT_RECONNECT_DELAYS_MS;
    const delayMs = delays[Math.min(reconnectAttempt, delays.length - 1)];
    reconnectAttempt += 1;
    onStateChange("reconnecting");
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      openSocket();
    }, delayMs);
  }

  function openSocket() {
    if (closedByClient || terminalRejection) return;
    clearReconnectTimer();
    if (socket) {
      const previous = socket;
      socket = null;
      detachSocket(previous);
      previous.close(1000, "reconnect");
    }

    let authenticatedParticipantId: string | null = null;
    let pendingAuthErrorCode: string | null = null;
    const retrying = hasConnectedOnce || reconnectAttempt > 0;
    onStateChange(retrying ? "reconnecting" : "connecting");
    const current = createWebSocket(buildRoomWsUrl(roomId, wsBaseUrl));
    socket = current;
    authTimer = setTimeout(() => {
      if (socket !== current) return;
      // 브라우저가 close 이벤트를 기다리는 동안에도 재시도와 최초 조회를 시작한다.
      handleClose(1006, "auth_timeout");
      current.close(4000, "auth_timeout");
    }, AUTH_TIMEOUT_MS);

    current.onopen = () => {
      if (socket !== current || closedByClient) return;
      if (!retrying) onStateChange("authenticating");
      current.send(
        JSON.stringify({
          type: "auth",
          data: { room_token: roomToken },
        }),
      );
    };

    current.onmessage = (messageEvent) => {
      if (socket !== current || closedByClient) return;
      const parsed = parseRoomWsEvent(messageEvent.data);
      if (!parsed || pendingAuthErrorCode !== null || terminalRejection) return;

      if (parsed.type === "auth.ok") {
        if (authenticatedParticipantId !== null) return;
        if (parsed.data.roomId !== roomId) {
          terminalRejection = true;
          onAuthError("FORBIDDEN", "요청한 방과 인증된 방이 다릅니다.");
          current.close(4403, "FORBIDDEN");
          return;
        }
        clearAuthTimer();
        const isReconnect = hasConnectedOnce;
        hasConnectedOnce = true;
        reconnectAttempt = 0;
        authenticatedParticipantId = parsed.data.participantId;
        authenticated = current;
        onStateChange("connected");
        onAuthenticated(parsed.data, isReconnect);
        return;
      }

      if (parsed.type === "auth.error") {
        if (authenticatedParticipantId !== null) return;
        pendingAuthErrorCode = parsed.data.code;
        onAuthError(parsed.data.code, parsed.data.message);
        return;
      }

      if (authenticatedParticipantId === null) return;
      if (
        parsed.type === "participant.left" &&
        parsed.data.participantId === authenticatedParticipantId
      ) {
        // 다른 탭에서 퇴장한 뒤 종료 코드가 유실돼도 다시 접속하지 않는다.
        if (parsed.data.reason === "left") {
          onAuthError("ROOM_TOKEN_INVALID", "이미 퇴장한 방입니다.");
        }
        terminalRejection = true;
      }

      onEvent(parsed);
    };

    current.onerror = () => {
      // 브라우저는 오류 뒤 곧바로 onclose를 호출하므로 재연결 판단은 onclose 한곳에서 처리한다.
    };

    current.onclose = (event) => handleClose(event.code, event.reason);

    function handleClose(code: number, reason: string) {
      if (socket !== current) return;
      socket = null;
      detachSocket(current);

      if (closedByClient) {
        onStateChange("disconnected");
        return;
      }

      // 4408(인증 시간 초과)은 일시적 지연일 수 있어 재연결을 허용하고, 그 외 거부 코드는 중단한다.
      const isTimeoutClose = code === 4408;
      const closeError = TERMINAL_CLOSE_CODES.get(code);
      if (!terminalRejection && pendingAuthErrorCode === null && closeError) {
        onAuthError(closeError, reason);
      }
      if (
        !isTimeoutClose &&
        (closeError !== undefined ||
          (pendingAuthErrorCode !== null &&
            TERMINAL_AUTH_ERROR_CODES.has(pendingAuthErrorCode)))
      ) {
        terminalRejection = true;
      }

      if (terminalRejection) {
        onStateChange("disconnected");
        return;
      }

      scheduleReconnect();
    }
  }

  return {
    connect() {
      closedByClient = false;
      terminalRejection = false;
      openSocket();
    },
    send(type, data) {
      // 인증을 마치기 전에 보내면 서버가 첫 메시지로 읽고 연결을 거절한다.
      // 닫히는 중인 연결은 보낸 것을 알리지 않고 버린다.
      if (!socket || socket !== authenticated || socket.readyState !== 1)
        return false;
      socket.send(JSON.stringify({ type, data }));
      return true;
    },
    reconnectNow() {
      if (closedByClient || terminalRejection) return;
      reconnectAttempt = 0;
      openSocket();
    },
    disconnect() {
      closedByClient = true;
      clearReconnectTimer();
      if (socket) {
        const current = socket;
        socket = null;
        detachSocket(current);
        current.close(1000, "client_leave");
      }
      onStateChange("disconnected");
    },
  };
}
