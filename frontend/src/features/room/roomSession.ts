import { create } from "zustand";
import { ApiError } from "../../shared/api/client";
import { defaultRoomApi, type FetchRoomDetail } from "./roomApi";
import type {
  InterpretationStatus,
  RoomDetail,
  RoomInfo,
  RoomInvite,
  RoomParticipant,
  RoomSettings,
  RoomWsEvent,
  VoiceCloneStatus,
} from "./roomSchemas";
import {
  createRoomSocket,
  type RoomSocketConnectionState,
  type RoomSocketHandle,
  type WebSocketFactory,
} from "./roomSocket";

export type ListeningMode = "translated" | "original";

type SavedAudioSettings = {
  listeningMode: ListeningMode;
  volumes: Record<string, number>;
};

export type RoomSessionState = {
  roomId: string | null;
  myParticipantId: string | null;
  connectionState: RoomSocketConnectionState;
  authErrorCode: string | null;
  removedByHost: boolean;
  left: boolean;
  syncErrorCode: string | null;
  room: RoomInfo | null;
  invite: RoomInvite | null;
  participants: Record<string, RoomParticipant>;
  mySettings: RoomSettings | null;
  interpretationStatus: InterpretationStatus;
  voiceCloneStatus: VoiceCloneStatus | null;
  listeningMode: ListeningMode;
  participantVolumes: Record<string, number>;
  savedAudioBeforeFallback: SavedAudioSettings | null;
  /** 방 용어집을 다시 읽어야 할 때마다 1씩 커진다. */
  glossaryChanges: number;
};

const initialSessionState: RoomSessionState = {
  roomId: null,
  myParticipantId: null,
  connectionState: "idle",
  authErrorCode: null,
  removedByHost: false,
  left: false,
  syncErrorCode: null,
  room: null,
  invite: null,
  participants: {},
  mySettings: null,
  interpretationStatus: { state: "ok", stage: null },
  voiceCloneStatus: null,
  listeningMode: "translated",
  participantVolumes: {},
  savedAudioBeforeFallback: null,
  glossaryChanges: 0,
};

export const useRoomSession = create<RoomSessionState>(
  () => initialSessionState,
);

let activeSocket: RoomSocketHandle | null = null;
const SYNC_RETRY_MS = 5000;
let syncRetry: ReturnType<typeof setTimeout> | null = null;
let activeSync: { controller: AbortController; events: RoomWsEvent[] } | null =
  null;
let sessionGeneration = 0;
let refresh: (() => Promise<void>) | null = null;

export function refreshRoomSession() {
  return refresh?.();
}

// 통화 상태는 매초 갱신된다. 진행 중인 조회나 오류 복구를 통화 쪽에서 다시 시작하지 않는다.
export function refreshRoomForCall() {
  const state = useRoomSession.getState();
  if (
    !state.room ||
    state.authErrorCode ||
    state.syncErrorCode ||
    activeSync ||
    syncRetry !== null
  )
    return;
  return refresh?.();
}

// 코드 발급 이전에 시작된 상세 조회가 늦게 끝나도 이전 코드가 다시 노출되지 않게 한다.
export function updateRoomCode(code: string | null) {
  useRoomSession.setState(({ invite }) => ({
    invite: invite && { ...invite, roomCode: code },
  }));
  if (!activeSync && code !== null) return;
  if (navigator.onLine !== false) {
    void refreshRoomSession();
    return;
  }
  // 재발급 요청까지 다시 보내면 유효한 코드가 또 바뀐다. 네트워크 복귀 후 조회만 한다.
  cancelSync();
  const controller = new AbortController();
  activeSync = { controller, events: [] };
  window.addEventListener("online", () => void refreshRoomSession(), {
    once: true,
    signal: controller.signal,
  });
}

function cancelSync() {
  if (syncRetry !== null) clearTimeout(syncRetry);
  syncRetry = null;
  activeSync?.controller.abort();
  activeSync = null;
}

export function roomAccessError(error: unknown) {
  if (!(error instanceof ApiError)) return null;
  // 프록시가 응답 본문을 바꿔도 만료된 방 정보를 계속 표시하지 않는다.
  if (error.status === 401 || error.code === "ROOM_TOKEN_INVALID")
    return "ROOM_TOKEN_INVALID";
  if (error.status === 403 || error.code === "FORBIDDEN") return "FORBIDDEN";
  if (error.status === 404) return "NOT_FOUND";
  return null;
}

function isTemporaryFailure(error: unknown) {
  if (error instanceof ApiError)
    return (
      error.status === 0 ||
      error.status === 408 ||
      error.status === 429 ||
      error.status >= 500
    );
  return (
    error instanceof TypeError ||
    (error instanceof DOMException &&
      (error.name === "TimeoutError" || error.name === "AbortError"))
  );
}

function applyInterpretationStatus(
  state: RoomSessionState,
  nextStatus: InterpretationStatus,
): Partial<RoomSessionState> {
  if (nextStatus.state === "failed") {
    // 장애 중 임시로 전환한 원음 상태는 사용자 설정에 덮어쓰지 않고 기존 청취 설정을 따로 보존한다.
    const saved = state.savedAudioBeforeFallback ?? {
      listeningMode: state.listeningMode,
      volumes: { ...state.participantVolumes },
    };
    return {
      interpretationStatus: nextStatus,
      savedAudioBeforeFallback: saved,
      listeningMode: "original",
    };
  }

  if (state.savedAudioBeforeFallback !== null) {
    return {
      interpretationStatus: nextStatus,
      listeningMode: state.savedAudioBeforeFallback.listeningMode,
      participantVolumes: { ...state.savedAudioBeforeFallback.volumes },
      savedAudioBeforeFallback: null,
    };
  }

  return { interpretationStatus: nextStatus };
}

function applyRoomDetail(
  state: RoomSessionState,
  detail: RoomDetail,
): Partial<RoomSessionState> {
  const nextParticipants: Record<string, RoomParticipant> = {};
  for (const participant of detail.participants) {
    nextParticipants[participant.participantId] = participant;
  }

  // 재연결 후 퇴장한 참여자의 음량 항목만 제거하고 남은 참여자 설정은 유지한다.
  const nextVolumes: Record<string, number> = {};
  for (const [id, volume] of Object.entries(state.participantVolumes)) {
    if (Object.hasOwn(nextParticipants, id)) {
      nextVolumes[id] = volume;
    }
  }
  const baseListeningMode: ListeningMode = detail.mySettings.interpretationOn
    ? "translated"
    : "original";

  // 재연결 재조회 시 서버의 최신 interpretation_on을 기준으로 복원 대상을 맞춘다.
  const nextSavedFallback: SavedAudioSettings | null =
    state.savedAudioBeforeFallback === null
      ? null
      : {
          listeningMode: baseListeningMode,
          volumes: Object.fromEntries(
            Object.entries(state.savedAudioBeforeFallback.volumes).filter(
              ([id]) => Object.hasOwn(nextParticipants, id),
            ),
          ),
        };

  const baseState: RoomSessionState = {
    ...state,
    myParticipantId: detail.myParticipantId,
    room: detail.room,
    invite: detail.invite,
    participants: nextParticipants,
    mySettings: detail.mySettings,
    voiceCloneStatus: detail.voiceCloneStatus,
    syncErrorCode: null,
    participantVolumes: nextVolumes,
    savedAudioBeforeFallback: nextSavedFallback,
    listeningMode:
      nextSavedFallback !== null ? state.listeningMode : baseListeningMode,
  };

  return {
    myParticipantId: baseState.myParticipantId,
    room: baseState.room,
    invite: baseState.invite,
    participants: baseState.participants,
    mySettings: baseState.mySettings,
    voiceCloneStatus: baseState.voiceCloneStatus,
    syncErrorCode: null,
    participantVolumes: baseState.participantVolumes,
    listeningMode: baseState.listeningMode,
    ...applyInterpretationStatus(baseState, detail.interpretationStatus),
  };
}

function applyRoomEvent(
  state: RoomSessionState,
  event: RoomWsEvent,
): Partial<RoomSessionState> {
  switch (event.type) {
    case "participant.joined":
    case "participant.updated":
      return {
        participants: {
          ...state.participants,
          [event.data.participant.participantId]: event.data.participant,
        },
      };
    case "participant.left": {
      const rest = { ...state.participants };
      delete rest[event.data.participantId];
      const nextVolumes = { ...state.participantVolumes };
      delete nextVolumes[event.data.participantId];
      const saved = state.savedAudioBeforeFallback;
      const savedVolumes = { ...saved?.volumes };
      delete savedVolumes[event.data.participantId];
      const isMeRemoved =
        event.data.reason === "removed" &&
        event.data.participantId === state.myParticipantId;
      return {
        participants: rest,
        participantVolumes: nextVolumes,
        savedAudioBeforeFallback: saved
          ? { ...saved, volumes: savedVolumes }
          : null,
        ...(isMeRemoved ? { removedByHost: true } : {}),
      };
    }
    case "room.updated":
      return { room: event.data.room };
    case "interpretation.status":
      return applyInterpretationStatus(state, event.data);
    case "voice_clone.status":
      return { voiceCloneStatus: event.data };
    case "glossary.updated":
    case "auth.ok":
    case "auth.error":
      return {};
  }
}

function markGlossaryChanged() {
  useRoomSession.setState(({ glossaryChanges }) => ({
    glossaryChanges: glossaryChanges + 1,
  }));
}

export type ConnectRoomSessionOptions = {
  roomId: string;
  roomToken: string;
  participantId?: string;
  wsBaseUrl?: string;
  fetchRoomDetail?: FetchRoomDetail;
  createWebSocket?: WebSocketFactory;
  reconnectDelaysMs?: readonly number[];
  previousAccessError?: string;
};

/**
 * 방 WebSocket 세션을 시작한다. 화면 이동 시 유지되며, 다른 방으로 교체하거나 퇴장할 때만 정리한다.
 */
export function connectRoomSession(options: ConnectRoomSessionOptions): void {
  disconnectRoomSession();
  const generation = ++sessionGeneration;
  let authenticated = false;
  let initialReadStarted = false;
  let denied = options.previousAccessError;
  const fetchDetail = options.fetchRoomDetail ?? defaultRoomApi.fetchRoomDetail;

  useRoomSession.setState({
    ...initialSessionState,
    roomId: options.roomId,
    myParticipantId: options.participantId ?? null,
    connectionState: "connecting",
  });

  function endSession(code: string, departure?: "left" | "removed") {
    cancelSync();
    refresh = null;
    activeSocket?.disconnect();
    useRoomSession.setState({
      ...initialSessionState,
      roomId: options.roomId,
      connectionState: "disconnected",
      removedByHost: departure === "removed",
      left: !!departure,
      authErrorCode: code,
    });
  }

  async function syncRoomState() {
    cancelSync();
    const controller = new AbortController();
    const events: RoomWsEvent[] = [];
    activeSync = { controller, events };
    try {
      const detail = await fetchDetail(
        options.roomId,
        options.roomToken,
        controller.signal,
      );
      // 이전 방이나 교체된 세션의 늦은 조회 응답이 현재 방 상태를 덮어쓰지 않게 막는다.
      if (
        controller.signal.aborted ||
        generation !== sessionGeneration ||
        useRoomSession.getState().roomId !== options.roomId
      ) {
        return;
      }
      if (
        detail.myParticipantId !== useRoomSession.getState().myParticipantId
      ) {
        if (options.participantId) endSession("FORBIDDEN");
        else useRoomSession.setState({ syncErrorCode: "SYNC_FAILED" });
        return;
      }
      // 조회 중 받은 변경을 다시 적용해 오래된 응답이 화면을 되돌리지 않게 한다.
      denied = undefined;
      useRoomSession.setState((current) => {
        let next = { ...current, ...applyRoomDetail(current, detail) };
        for (const event of events) {
          next = { ...next, ...applyRoomEvent(next, event) };
        }
        return next;
      });
      // 조회 중 마지막으로 받은 인원수와도 다르면 누락된 명단을 한 번 더 확인한다.
      const last = events.findLast((event) => "count" in event.data);
      if (
        last &&
        "count" in last.data &&
        last.data.count !==
          Object.keys(useRoomSession.getState().participants).length
      ) {
        void syncRoomState();
      }
    } catch (error) {
      if (generation !== sessionGeneration || controller.signal.aborted) {
        return;
      }
      // 권한 만료 후 수동으로 다시 확인했다면 방 조회가 성공해야 재입장 안내를 해제한다.
      const rejection = roomAccessError(error) ?? denied;
      if (rejection) {
        endSession(rejection);
        return;
      }
      // 소켓이 정상이어도 방 상세만 실패할 수 있다. 정상 조회 후에는 예약하지 않는다.
      if (isTemporaryFailure(error))
        syncRetry = setTimeout(() => void syncRoomState(), SYNC_RETRY_MS);
      const code = error instanceof ApiError ? error.code : "SYNC_FAILED";
      useRoomSession.setState({ syncErrorCode: code });
    } finally {
      if (activeSync?.controller === controller) activeSync = null;
    }
  }

  refresh = syncRoomState;
  activeSocket = createRoomSocket({
    roomId: options.roomId,
    roomToken: options.roomToken,
    wsBaseUrl: options.wsBaseUrl,
    createWebSocket: options.createWebSocket,
    reconnectDelaysMs: options.reconnectDelaysMs,
    onStateChange(connectionState) {
      if (generation !== sessionGeneration) return;
      if (
        (connectionState === "reconnecting" && authenticated) ||
        connectionState === "disconnected"
      ) {
        cancelSync();
      }
      // 최초 연결 자체가 실패한 경우에만 입장 정보로 기본 화면을 한 번 연다.
      if (
        connectionState === "reconnecting" &&
        !authenticated &&
        !initialReadStarted &&
        options.participantId
      ) {
        initialReadStarted = true;
        void syncRoomState();
      }
      const state = useRoomSession.getState();
      if (connectionState === "disconnected" && state.authErrorCode) {
        refresh = null;
        useRoomSession.setState({
          ...initialSessionState,
          roomId: options.roomId,
          connectionState,
          authErrorCode: state.authErrorCode,
        });
        return;
      }
      useRoomSession.setState({
        connectionState,
        ...(connectionState === "reconnecting" ? { authErrorCode: null } : {}),
      });
    },
    onAuthenticated(auth) {
      if (generation !== sessionGeneration) return;
      if (
        options.participantId &&
        auth.participantId !== options.participantId
      ) {
        endSession("FORBIDDEN");
        return;
      }
      // 끊긴 동안 바뀐 용어는 알림을 받지 못했으므로 다시 읽게 한다.
      if (authenticated) markGlossaryChanged();
      authenticated = true;
      useRoomSession.setState({
        myParticipantId: auth.participantId,
        authErrorCode: null,
      });
      // 끊긴 동안의 이벤트 재전송에 의존하지 않고 방 상태를 재조회해 복원한다.
      void syncRoomState();
    },
    onEvent(event) {
      if (generation !== sessionGeneration) return;
      if (event.type === "glossary.updated") {
        markGlossaryChanged();
        return;
      }
      activeSync?.events.push(event);
      useRoomSession.setState((current) => applyRoomEvent(current, event));
      if (
        event.type === "participant.left" &&
        event.data.participantId === useRoomSession.getState().myParticipantId
      ) {
        endSession("ROOM_TOKEN_INVALID", event.data.reason);
        return;
      }
      if (
        !activeSync &&
        (event.type === "participant.joined" ||
          event.type === "participant.left" ||
          event.type === "participant.updated") &&
        Object.keys(useRoomSession.getState().participants).length !==
          event.data.count
      ) {
        void syncRoomState();
      }
    },
    onAuthError(code) {
      if (generation !== sessionGeneration) return;
      useRoomSession.setState({ authErrorCode: code });
    },
  });

  activeSocket.connect();
}

export function setRoomParticipantVolume(
  participantId: string,
  volume: number,
): void {
  useRoomSession.setState((state) => ({
    participantVolumes: {
      ...state.participantVolumes,
      [participantId]: volume,
    },
  }));
}

export function setRoomListeningMode(mode: ListeningMode): void {
  useRoomSession.setState({ listeningMode: mode });
}

export function reconnectRoomSession(): void {
  activeSocket?.reconnectNow();
}

export function disconnectRoomSession(): void {
  refresh = null;
  sessionGeneration += 1;
  cancelSync();
  if (activeSocket) {
    const socket = activeSocket;
    activeSocket = null;
    socket.disconnect();
  }
  useRoomSession.setState(initialSessionState);
}
