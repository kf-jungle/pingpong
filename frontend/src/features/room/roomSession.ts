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
};

const initialSessionState: RoomSessionState = {
  roomId: null,
  myParticipantId: null,
  connectionState: "idle",
  authErrorCode: null,
  removedByHost: false,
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
};

export const useRoomSession = create<RoomSessionState>(
  () => initialSessionState,
);

let activeSocket: RoomSocketHandle | null = null;
let activeSync: { controller: AbortController; events: RoomWsEvent[] } | null =
  null;
let sessionGeneration = 0;

function cancelSync() {
  activeSync?.controller.abort();
  activeSync = null;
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

export type ConnectRoomSessionOptions = {
  roomId: string;
  roomToken: string;
  wsBaseUrl?: string;
  fetchRoomDetail?: FetchRoomDetail;
  onParticipantJoined?: (participant: RoomParticipant) => void;
  onGlossaryUpdated?: () => void;
  createWebSocket?: WebSocketFactory;
  reconnectDelaysMs?: readonly number[];
};

/**
 * 방 WebSocket 세션을 시작한다. 화면 이동 시 유지되며, 다른 방으로 교체하거나 퇴장할 때만 정리한다.
 */
export function connectRoomSession(options: ConnectRoomSessionOptions): void {
  disconnectRoomSession();
  const generation = ++sessionGeneration;
  const fetchDetail = options.fetchRoomDetail ?? defaultRoomApi.fetchRoomDetail;

  useRoomSession.setState({
    ...initialSessionState,
    roomId: options.roomId,
    connectionState: "connecting",
  });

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
        useRoomSession.setState({ syncErrorCode: "SYNC_FAILED" });
        return;
      }
      // 조회 중 받은 변경을 다시 적용해 오래된 응답이 화면을 되돌리지 않게 한다.
      useRoomSession.setState((current) => {
        let next = { ...current, ...applyRoomDetail(current, detail) };
        for (const event of events) {
          next = { ...next, ...applyRoomEvent(next, event) };
        }
        return next;
      });
    } catch (error) {
      if (generation !== sessionGeneration || controller.signal.aborted) {
        return;
      }
      if (
        error instanceof ApiError &&
        (error.code === "ROOM_TOKEN_INVALID" || error.code === "FORBIDDEN")
      ) {
        useRoomSession.setState({ authErrorCode: error.code });
        activeSocket?.disconnect();
        return;
      }
      const code = error instanceof ApiError ? error.code : "SYNC_FAILED";
      useRoomSession.setState({ syncErrorCode: code });
    } finally {
      if (activeSync?.controller === controller) activeSync = null;
    }
  }

  activeSocket = createRoomSocket({
    roomId: options.roomId,
    roomToken: options.roomToken,
    wsBaseUrl: options.wsBaseUrl,
    createWebSocket: options.createWebSocket,
    reconnectDelaysMs: options.reconnectDelaysMs,
    onStateChange(connectionState) {
      if (generation !== sessionGeneration) return;
      if (
        connectionState === "reconnecting" ||
        connectionState === "disconnected"
      ) {
        cancelSync();
      }
      useRoomSession.setState({
        connectionState,
        ...(connectionState === "reconnecting" ? { authErrorCode: null } : {}),
      });
    },
    onAuthenticated(auth) {
      if (generation !== sessionGeneration) return;
      useRoomSession.setState({
        myParticipantId: auth.participantId,
        authErrorCode: null,
        syncErrorCode: null,
      });
      // 끊긴 동안의 이벤트 재전송에 의존하지 않고 방 상태를 재조회해 복원한다.
      void syncRoomState();
    },
    onEvent(event) {
      if (generation !== sessionGeneration) return;
      if (event.type === "glossary.updated") {
        options.onGlossaryUpdated?.();
        return;
      }
      activeSync?.events.push(event);
      useRoomSession.setState((current) => applyRoomEvent(current, event));
      if (event.type === "participant.joined")
        options.onParticipantJoined?.(event.data.participant);
      if (
        event.type === "participant.left" &&
        event.data.participantId === useRoomSession.getState().myParticipantId
      ) {
        cancelSync();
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
  sessionGeneration += 1;
  cancelSync();
  if (activeSocket) {
    const socket = activeSocket;
    activeSocket = null;
    socket.disconnect();
  }
  useRoomSession.setState(initialSessionState);
}
