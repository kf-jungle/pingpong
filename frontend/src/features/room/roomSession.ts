import type { PartyDestination } from "../party/partyNavigation";
import { playDeparture } from "./departure";
import { z } from "zod";
import { create } from "zustand";
import { ApiError } from "../../shared/api/client";
import {
  currentRoomSession,
  defaultRoomApi,
  issueCode,
  updateRoom,
  updateRoomRecruitment,
  requireRoomConnection,
  leaveRoom,
  removeParticipant,
  roomError,
  type FetchRoomDetail,
  type RoomChange,
  type RoomSession,
} from "./roomApi";
import { useSession } from "./session";
import { useReadAloud } from "../agent/readAloud";
import { knownDraft, type RoomDraft } from "./roomDraft";
import {
  agentConfirmSchema,
  type AgentConfirm,
  type AgentReply,
  type ClientCommand,
  type InterpretationStatus,
  type Lang,
  type RoomDetail,
  type RoomInfo,
  type RoomInvite,
  type RoomParticipant,
  type RoomSettings,
  type RoomWsEvent,
  type VoiceCloneStatus,
  type UtteranceCheck,
} from "./roomSchemas";
import {
  createRoomSocket,
  type RoomSocketConnectionState,
  type RoomSocketHandle,
  type WebSocketFactory,
} from "./roomSocket";

export type ListeningMode = "translated" | "original";

/** 방에서 나간 뒤 이어서 할 일. 명령으로 만드는 새 방이면 그 초안을 담는다. */
export type AfterLeave =
  PartyDestination | { newRoom: RoomDraft; requestId?: string };

type SavedAudioSettings = {
  listeningMode: ListeningMode;
  volumes: Record<string, number>;
};

export type RoomSessionState = {
  roomId: string | null;
  sessionVersion: number | null;
  myParticipantId: string | null;
  connectionState: RoomSocketConnectionState;
  authErrorCode: string | null;
  removedByHost: boolean;
  left: boolean;
  leaving: boolean;
  afterLeave: AfterLeave | null;
  removing: boolean;
  leaveError: string | null;
  syncErrorCode: string | null;
  room: RoomInfo | null;
  invite: RoomInvite | null;
  /** 서버에 보내고 기다리는 방 정보 변경 */
  changingRoom: RoomChange | null;
  roomChangeError: { change: RoomChange; message: string } | null;
  issuingCode: boolean;
  issueError: string | null;
  codeBeforeIssue: string | null;
  participants: Record<string, RoomParticipant>;
  mySettings: RoomSettings | null;
  interpretationStatus: InterpretationStatus;
  voiceCloneStatus: VoiceCloneStatus | null;
  listeningMode: ListeningMode;
  participantVolumes: Record<string, number>;
  /** 음소거한 팀원. 해제하면 돌아갈 음량을 participantVolumes에 그대로 두려고 따로 적는다. */
  mutedParticipants: string[];
  savedAudioBeforeFallback: SavedAudioSettings | null;
  /** 방 용어집을 다시 읽어야 할 때마다 1씩 커진다. */
  glossaryChanges: number;
  /** 확인을 기다리는 내 말. 대화 내용이라 방을 나가면 함께 지우고 브라우저에 저장하지 않는다. */
  utteranceChecks: UtteranceCheck[];
  /** 이미 닫은 확인. 같은 요청이 다시 와도 띄우지 않는다. */
  closedChecks: string[];
  /** 명령의 마지막 질문이나 결과. 말로 내든 글로 내든 여기에 모이고 나에게만 온다. */
  agentReply: AgentReply | null;
  /** 실행해도 되는지 묻는 명령. 답했으면 결과가 올 때까지 남겨 둔다. */
  agentConfirm: (AgentConfirm & { answered: boolean }) | null;
  /** 이 방에서 끝난 명령의 결과. 같은 결과가 두 길로 오므로 늦게 온 쪽을 거른다. */
  endedReplies: AgentReply[];
};

const initialSessionState: RoomSessionState = {
  roomId: null,
  sessionVersion: null,
  myParticipantId: null,
  connectionState: "idle",
  authErrorCode: null,
  removedByHost: false,
  left: false,
  leaving: false,
  afterLeave: null,
  removing: false,
  leaveError: null,
  syncErrorCode: null,
  room: null,
  invite: null,
  changingRoom: null,
  roomChangeError: null,
  issuingCode: false,
  issueError: null,
  codeBeforeIssue: null,
  participants: {},
  mySettings: null,
  interpretationStatus: { state: "ok", stage: null },
  voiceCloneStatus: null,
  listeningMode: "translated",
  participantVolumes: {},
  mutedParticipants: [],
  savedAudioBeforeFallback: null,
  glossaryChanges: 0,
  utteranceChecks: [],
  closedChecks: [],
  agentReply: null,
  agentConfirm: null,
  endedReplies: [],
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
/** 이 방에서 실행한 명령의 결과. 같은 명령을 다시 받으면 실행하지 않고 그대로 돌려준다. */
const commandResults = new Map<string, object | Promise<object>>();
let refresh: (() => Promise<void>) | null = null;

/** 답을 기다리는 질문의 명령 ID. 글로 적은 답을 이 ID와 함께 보낸다. */
export function openQuestion() {
  const { agentConfirm, agentReply } = useRoomSession.getState();
  if (agentConfirm)
    return agentConfirm.answered ? null : agentConfirm.commandId;
  return agentReply?.state === "clarifying" ? agentReply.commandId : null;
}

/** 입력창 명령의 HTTP 응답. WebSocket으로 온 것과 같은 자리에 넣고, 이미 받은 것이면 버린다. */
export function receiveAgentReply(session: RoomSession, reply: AgentReply) {
  const state = useRoomSession.getState();
  const { commandId, text } = reply;
  if (
    state.roomId !== session.roomId ||
    state.myParticipantId !== session.participantId
  )
    return;
  if (reply.state === "needs_confirm") {
    // 번역까지 채워진 확인 요청을 번역이 없던 첫 응답으로 되돌리지 않는다.
    if (state.agentConfirm?.commandId === commandId) return;
    const asked = agentConfirmSchema.safeParse({
      command_id: commandId,
      name: reply.name,
      values: reply.values,
      text,
    });
    if (asked.success)
      useRoomSession.setState((current) =>
        applyRoomEvent(current, {
          type: "agent.confirm_request",
          data: asked.data,
        }),
      );
    return;
  }
  useRoomSession.setState((current) =>
    applyRoomEvent(current, {
      type: "agent.reply",
      // 내가 적은 글에는 늘 답이 보여야 한다.
      data: { ...reply, text: text ?? "처리하지 못했어요." },
    }),
  );
}

/** 끝났다는 알림을 놓친 질문을 끝낸다. 남겨 두면 다음 글이 이미 끝난 질문의 답으로 간다. */
export function endQuestion(commandId: string) {
  useRoomSession.setState((state) =>
    applyAgentReply(state, {
      commandId,
      state: "cancelled",
      name: null,
      values: null,
      code: "CONFIRM_EXPIRED",
      text: null,
    }),
  );
}

/** 명령의 확인 요청에 답한다. 답이 닿지 않으면 서버가 시간이 지난 뒤 아무것도 바꾸지 않고 끝낸다. */
export function answerAgentConfirm(commandId: string, yes: boolean) {
  const { agentConfirm } = useRoomSession.getState();
  if (agentConfirm?.commandId !== commandId || agentConfirm.answered) return;
  const sent = activeSocket?.send("agent.confirm", {
    command_id: commandId,
    answer: yes ? "yes" : "no",
  });
  // 다시 연결하는 중이라 보내지 못했으면 연결된 뒤 다시 누를 수 있게 둔다.
  if (!sent) return;
  useRoomSession.setState({
    agentConfirm: { ...agentConfirm, answered: true },
  });
}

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

function isCurrentHost(session: RoomSession, generation: number) {
  const state = useRoomSession.getState();
  return (
    generation === sessionGeneration &&
    useSession.getState().current?.roomToken === session.roomToken &&
    state.roomId === session.roomId &&
    state.myParticipantId === session.participantId &&
    state.room?.hostParticipantId === session.participantId
  );
}

export async function changeRecruitment(
  session: RoomSession,
  title: string,
  game?: string,
) {
  const generation = sessionGeneration;
  const state = useRoomSession.getState();
  const channel = state.room?.voiceChannel;
  if (!channel || state.leaving || !isCurrentHost(session, generation))
    throw new ApiError("ROOM_SESSION_CHANGED", 409);
  try {
    const updated = await updateRoomRecruitment(session, title, game);
    if (!isCurrentHost(session, generation)) return;
    if (
      updated.voiceChannel?.channelId !== channel.channelId ||
      updated.voiceChannel.recruitmentTitle !== (title || null)
    )
      throw new ApiError("INVALID_RESPONSE", 200);
    if (useRoomSession.getState().room === state.room)
      useRoomSession.setState((now) => withRoom(now, updated));
    if (activeSync) await refreshRoomSession();
  } catch (e) {
    if (isCurrentHost(session, generation) && navigator.onLine !== false)
      await refreshRoomSession();
    throw e;
  }
}

/** 게임을 바꾸면 서버가 앞 게임의 방 용어를 숨긴다. 어디에서 알게 되든 용어도 다시 읽게 한다. */
const withRoom = (
  { room: before, glossaryChanges }: RoomSessionState,
  room: RoomInfo,
) => ({
  room,
  glossaryChanges:
    before && before.game !== room.game ? glossaryChanges + 1 : glossaryChanges,
});

const isApplied = (room: RoomInfo | null, change: RoomChange) =>
  !!room &&
  Object.entries(change).every(
    ([key, value]) => room[key as "visibility" | "game" | "map"] === value,
  );

/** 방장이 공개 범위나 게임, 맵을 바꾼다. */
export async function changeRoom(session: RoomSession, change: RoomChange) {
  const generation = sessionGeneration;
  const state = useRoomSession.getState();
  if (
    !isCurrentHost(session, generation) ||
    state.changingRoom ||
    state.leaving ||
    isApplied(state.room, change)
  )
    return;
  useRoomSession.setState({ changingRoom: change, roomChangeError: null });
  try {
    const updated = await updateRoom(session, change);
    if (!isCurrentHost(session, generation)) return;
    if (
      updated.hostParticipantId !== session.participantId ||
      !isApplied(updated, change)
    ) {
      throw new ApiError("INVALID_RESPONSE", 200);
    }
    // 더 늦게 온 HTTP 응답으로 승계나 방 정보 변경 알림을 덮어쓰지 않는다.
    if (useRoomSession.getState().room === state.room)
      useRoomSession.setState((now) => withRoom(now, updated));
    if (activeSync || !isApplied(useRoomSession.getState().room, change))
      await refreshRoomSession();
  } catch (error) {
    if (!isCurrentHost(session, generation)) return;
    if (roomAccessError(error) === "ROOM_TOKEN_INVALID") {
      endSession("ROOM_TOKEN_INVALID");
      return;
    }
    useRoomSession.setState({
      roomChangeError: { change, message: roomError(error) },
    });
    // 권한이 바뀌거나 변경 결과만 유실됐을 수 있어 최신 상태를 확인한다.
    if (navigator.onLine !== false) await refreshRoomSession();
  } finally {
    if (generation === sessionGeneration)
      useRoomSession.setState({ changingRoom: null });
  }
}

// 게스트인지 알려 주지 않는 계약이므로 내보내기 뒤에는 방장만 새 초대를 조회한다.
function refreshAfterRemoval() {
  useRoomSession.setState({
    invite: null,
    issueError: null,
    codeBeforeIssue: null,
  });
  return refreshRoomSession();
}

export async function removeRoomParticipant(
  session: RoomSession,
  participantId: string,
) {
  const generation = sessionGeneration;
  const state = useRoomSession.getState();
  if (
    !isCurrentHost(session, generation) ||
    state.leaving ||
    state.removing ||
    state.issuingCode ||
    participantId === session.participantId ||
    !Object.hasOwn(state.participants, participantId)
  )
    return "참여자와 방장 권한을 다시 확인해 주세요.";
  useRoomSession.setState({ removing: true });
  try {
    await removeParticipant(session, participantId);
    // 소켓 알림이 먼저 도착한 경우 이미 새 초대를 조회하고 있다.
    if (
      isCurrentHost(session, generation) &&
      Object.hasOwn(useRoomSession.getState().participants, participantId)
    ) {
      await refreshAfterRemoval();
    }
    return null;
  } catch (error) {
    if (!isCurrentHost(session, generation)) return null;
    const rejection = roomAccessError(error);
    if (rejection === "ROOM_TOKEN_INVALID") {
      endSession(rejection);
      return null;
    }
    if (
      error instanceof ApiError &&
      error.code === "CLIENT_OFFLINE" &&
      error.status === 0
    )
      return roomError(error);
    // 결과가 유실되어도 내보내기를 되풀이하지 않고 명단과 초대를 함께 확인한다.
    await refreshAfterRemoval();
    if (rejection === "NOT_FOUND") return "이미 방을 나간 참여자예요.";
    if (rejection === "FORBIDDEN") return "참여자를 내보낼 권한이 없어요.";
    return "내보내기 결과를 확인하지 못했어요. 참여자 목록을 다시 확인해 주세요.";
  } finally {
    if (generation === sessionGeneration)
      useRoomSession.setState({ removing: false });
  }
}

// 생성 직후와 초대창이 같은 발급 상태를 사용한다. 표시한 코드가 이미 바뀌었다면 재발급하지 않는다.
export async function issueRoomCode(
  session: RoomSession,
  displayedCode: string | null,
) {
  const generation = sessionGeneration;
  const state = useRoomSession.getState();
  if (
    !isCurrentHost(session, generation) ||
    state.issuingCode ||
    state.removing ||
    state.leaving ||
    state.invite?.roomCode !== displayedCode
  )
    return;
  useRoomSession.setState({
    issuingCode: true,
    issueError: null,
    codeBeforeIssue: null,
  });
  try {
    requireRoomConnection();
    const code = await issueCode(session);
    if (!isCurrentHost(session, generation)) return;
    // 다른 탭의 내보내기로 링크가 교체됐다면 늦게 받은 숫자 코드도 신뢰하지 않는다.
    if (useRoomSession.getState().invite?.inviteUrl !== state.invite.inviteUrl)
      await refreshRoomSession();
    else updateRoomCode(code);
  } catch (error) {
    if (!isCurrentHost(session, generation)) return;
    // 방장 권한만 바뀌었을 수 있으므로 발급을 반복하지 않고 방 정보만 확인한다.
    if (roomAccessError(error)) {
      useRoomSession.setState({
        issueError: "초대 코드를 발급하지 못했어요. 다시 시도해 주세요.",
      });
      await refreshRoomSession();
      return;
    }
    useRoomSession.setState({ issueError: roomError(error) });
    if (
      error instanceof ApiError &&
      (error.status === 0 ||
        (error.status >= 400 && error.status < 500 && error.status !== 408))
    )
      return;
    // 응답이 유실되면 상세 조회에서 이전 코드와 대조하기 전까지 복사를 막는다.
    useRoomSession.setState({ codeBeforeIssue: displayedCode });
    updateRoomCode(null);
  } finally {
    if (generation === sessionGeneration)
      useRoomSession.setState({ issuingCode: false });
  }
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

/** 저장된 내 설정을 반영한다. 저장 전에 시작된 상세 조회가 늦게 끝나 이전 설정으로 되돌리지 않게 다시 조회한다. */
export function applyRoomSettings(settings: RoomSettings) {
  useRoomSession.setState(({ participants, myParticipantId }) => {
    const me = myParticipantId && participants[myParticipantId];
    return {
      mySettings: settings,
      ...(me && {
        participants: {
          ...participants,
          [me.participantId]: { ...me, speakLang: settings.speakLang },
        },
      }),
    };
  });
  if (activeSync) void refreshRoomSession();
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
    sessionVersion:
      detail.mySessionVersion === undefined
        ? state.sessionVersion
        : Math.max(detail.mySessionVersion, state.sessionVersion ?? 0),
    myParticipantId: baseState.myParticipantId,
    ...withRoom(state, detail.room),
    invite: baseState.invite,
    // 발급 전과 같은 코드라면 실제 재발급 실패 안내를 유지한다.
    ...(!detail.invite ||
    (detail.invite.roomCode &&
      detail.invite.roomCode !==
        (state.codeBeforeIssue ?? state.invite?.roomCode))
      ? { issueError: null, codeBeforeIssue: null }
      : {}),
    participants: baseState.participants,
    mySettings: baseState.mySettings,
    voiceCloneStatus: baseState.voiceCloneStatus,
    syncErrorCode: null,
    participantVolumes: baseState.participantVolumes,
    mutedParticipants: state.mutedParticipants.filter((id) =>
      Object.hasOwn(nextParticipants, id),
    ),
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
    case "participant.updated": {
      const { participant } = event.data;
      // 내보낸 직후에 늦게 온 변경 알림으로 나간 사람을 되살리지 않는다. 내가 입장 알림을 놓친 것이면 인원수가 달라 다시 조회한다.
      if (
        event.type === "participant.updated" &&
        !Object.hasOwn(state.participants, participant.participantId)
      )
        return {};
      return {
        participants: {
          ...state.participants,
          [participant.participantId]: participant,
        },
      };
    }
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
        mutedParticipants: state.mutedParticipants.filter(
          (id) => id !== event.data.participantId,
        ),
        savedAudioBeforeFallback: saved
          ? { ...saved, volumes: savedVolumes }
          : null,
        ...(isMeRemoved ? { removedByHost: true } : {}),
      };
    }
    case "room.updated":
      // 조회 중에는 유효했던 승계도 최신 명단에서 이미 퇴장한 사람에게 되돌리지 않는다.
      if (!Object.hasOwn(state.participants, event.data.room.hostParticipantId))
        return {};
      return {
        ...withRoom(state, event.data.room),
        ...(event.data.room.hostParticipantId !== state.myParticipantId
          ? { invite: null, issueError: null, codeBeforeIssue: null }
          : {}),
      };
    case "interpretation.status":
      return applyInterpretationStatus(state, event.data);
    case "voice_clone.status":
      return { voiceCloneStatus: event.data };
    case "utterance.reported":
      return state.closedChecks.includes(event.data.id) ||
        state.utteranceChecks.some((check) => check.id === event.data.id)
        ? {}
        : { utteranceChecks: [...state.utteranceChecks, event.data] };
    case "agent.reply":
      return applyAgentReply(state, event.data);
    case "agent.confirm_request":
      // 번역은 이미 띄운 질문에 채운다. 그사이 끝난 질문이 늦게 온 번역 때문에 다시 뜨거나 새 질문을 가리지 않게 한다.
      if (
        hasEnded(state, event.data.commandId) ||
        (event.data.name === "upsert_room_glossary" &&
          event.data.values.translations &&
          event.data.commandId !== state.agentConfirm?.commandId)
      )
        return {};
      return {
        // 앞 명령의 답이 질문 옆에 남으면 이 질문의 답처럼 보인다.
        agentReply: null,
        agentConfirm: {
          ...event.data,
          // 답한 뒤에 늦게 온 번역이 답을 다시 묻지 않게 한다.
          answered:
            event.data.commandId === state.agentConfirm?.commandId &&
            state.agentConfirm.answered,
        },
      };
    case "client.command":
    case "glossary.updated":
    case "auth.ok":
    case "auth.error":
      return {};
  }
}

const hasEnded = ({ endedReplies }: RoomSessionState, commandId: string) =>
  endedReplies.some((ended) => ended.commandId === commandId);

function applyAgentReply(
  state: RoomSessionState,
  reply: AgentReply,
): Partial<RoomSessionState> {
  const { commandId, text } = reply;
  if (reply.state === "clarifying" || reply.state === "needs_confirm")
    // 끝났거나 이미 확인으로 넘어간 질문을 늦게 온 응답으로 다시 띄우지 않는다.
    return text === null ||
      hasEnded(state, commandId) ||
      state.agentConfirm?.commandId === commandId
      ? {}
      : { agentReply: reply, agentConfirm: null };
  const known = state.endedReplies.some(
    (ended) =>
      ended.commandId === commandId &&
      ended.state === reply.state &&
      ended.text === text,
  );
  // 나가지 못했다고 알린 뒤, 명령을 받았다는 서버의 늦은 답이 그 안내를 덮지 않게 한다.
  const failed = state.endedReplies.some(
    (ended) => ended.commandId === commandId && ended.state === "failed",
  );
  if (known || (failed && reply.state === "done")) return {};
  const endedReplies = [...state.endedReplies, reply];
  const asked = commandId === state.agentConfirm?.commandId;
  // 앞 질문이 끝났다는 늦은 알림이 새 질문을 지우지 않게 한다.
  if (text === null && commandId !== state.agentReply?.commandId && !asked)
    return { endedReplies };
  return {
    endedReplies,
    agentReply: reply,
    // 답했거나 시간이 지나 끝난 질문의 확인 창을 닫는다.
    ...(asked && { agentConfirm: null }),
  };
}

function endSession(code: string, departure?: "left" | "removed") {
  const { roomId, afterLeave } = useRoomSession.getState();
  cancelSync();
  refresh = null;
  activeSocket?.disconnect();
  useRoomSession.setState({
    ...initialSessionState,
    roomId,
    connectionState: "disconnected",
    removedByHost: departure === "removed",
    left: !!departure,
    // 퇴장 응답과 내 퇴장 이벤트 중 먼저 확인된 한 번만 이동한다.
    afterLeave: departure === "left" ? afterLeave : null,
    authErrorCode: code,
  });
}

export async function leaveRoomSession(
  session: RoomSession,
  afterLeave: AfterLeave | null = null,
) {
  const generation = sessionGeneration;
  function stillCurrent() {
    const current = useSession.getState().current;
    return (
      generation === sessionGeneration &&
      current?.roomToken === session.roomToken &&
      current.roomId === session.roomId &&
      current.participantId === session.participantId &&
      !useRoomSession.getState().left
    );
  }
  if (!stillCurrent() || useRoomSession.getState().leaving) return;
  useRoomSession.setState({ leaving: true, leaveError: null, afterLeave });
  try {
    await leaveRoom(session);
    // 내 퇴장 알림이 먼저 도착했거나 방을 옮겼다면 뒤늦은 응답은 무시한다.
    if (stillCurrent()) endSession("ROOM_TOKEN_INVALID", "left");
  } catch (error) {
    if (!stillCurrent()) return;
    const rejection = roomAccessError(error);
    if (rejection) {
      endSession(rejection);
      return;
    }
    let leaveError = roomError(error);
    // 응답이 오지 않았다면 같은 방 토큰으로 DELETE를 반복하기 전에 서버 상태를 확인한다.
    if (error instanceof TypeError || error instanceof DOMException) {
      leaveError =
        "퇴장 여부를 확인하지 못했어요. 연결을 확인하고 다시 시도해 주세요.";
      try {
        const result = await currentRoomSession(AbortSignal.timeout(10000));
        if (!stillCurrent()) return;
        if (result.state === "none") {
          endSession("ROOM_TOKEN_INVALID", "left");
          return;
        }
        if ("participantId" in result) {
          if (
            result.participantId !== session.participantId ||
            result.roomId !== session.roomId
          ) {
            endSession("ROOM_TOKEN_INVALID");
            return;
          }
          leaveError = "아직 이 방에 참여 중이에요. 퇴장을 다시 시도해 주세요.";
        }
      } catch {
        // 조회 실패나 세션 만료만으로 퇴장 성공으로 표시하지 않는다.
        if (!stillCurrent()) return;
      }
    }
    useRoomSession.setState({ leaving: false, leaveError, afterLeave: null });
  }
}

export function closeUtteranceCheck(id: string) {
  useRoomSession.setState(({ utteranceChecks, closedChecks }) => ({
    utteranceChecks: utteranceChecks.filter((check) => check.id !== id),
    closedChecks: [...closedChecks, id],
  }));
}

/** 보관 시간이 지난 말을 지운다. */
export function dropUtteranceChecks(expiresAt: number) {
  useRoomSession.setState(({ utteranceChecks }) => ({
    utteranceChecks: utteranceChecks.filter(
      (check) => check.expiresAt > expiresAt,
    ),
  }));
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

  commandResults.clear();
  useRoomSession.setState({
    ...initialSessionState,
    roomId: options.roomId,
    myParticipantId: options.participantId ?? null,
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
        if (options.participantId) endSession("FORBIDDEN");
        else useRoomSession.setState({ syncErrorCode: "SYNC_FAILED" });
        return;
      }
      const current = useSession.getState().current;
      if (
        current?.roomToken === options.roomToken &&
        current.resumeTarget &&
        !current.entry
      ) {
        if (
          !detail.myConsents ||
          !detail.myConsents.aiProcessing ||
          detail.mySessionVersion === undefined ||
          detail.mySessionVersion < (current.sessionVersion ?? 0) ||
          !detail.participants.some(
            (p) => p.participantId === current.participantId,
          )
        ) {
          throw new ApiError("INVALID_RESPONSE", 200);
        }
        useSession.setState({
          current: {
            ...current,
            voiceOrigin: detail.room.voiceChannel ?? undefined,
            entry: { consent: detail.myConsents, session: current },
          },
        });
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
      // 조회 도중 방장이 퇴장하고 승계 알림이 유실되면 인원수만으로 감지할 수 없다.
      const synced = useRoomSession.getState();
      const last = events.findLast((event) => "count" in event.data);
      if (
        (last &&
          "count" in last.data &&
          last.data.count !== Object.keys(synced.participants).length) ||
        events.some(
          (event) =>
            event.type === "participant.left" &&
            event.data.participantId === synced.room?.hostParticipantId,
        )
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
      if (event.type === "client.command") {
        answerCommand(event.data);
        return;
      }
      const before = useRoomSession.getState();
      // 연속 승계에서 앞선 방장의 알림이 늦으면 대기열에도 남기지 않는다.
      if (
        event.type === "room.updated" &&
        !Object.hasOwn(before.participants, event.data.room.hostParticipantId)
      ) {
        if (
          !before.room ||
          (!activeSync &&
            !Object.hasOwn(before.participants, before.room.hostParticipantId))
        )
          void syncRoomState();
        return;
      }
      activeSync?.events.push(event);
      useRoomSession.setState((current) => applyRoomEvent(current, event));
      if (
        event.type === "participant.left" &&
        !before.leaving &&
        event.data.participantId !== before.myParticipantId &&
        Object.hasOwn(before.participants, event.data.participantId)
      )
        playDeparture();

      if (
        event.type === "participant.left" &&
        event.data.participantId === useRoomSession.getState().myParticipantId
      ) {
        endSession("ROOM_TOKEN_INVALID", event.data.reason);
        return;
      }
      if (
        event.type === "participant.left" &&
        event.data.reason === "removed" &&
        (!before.room ||
          before.room.hostParticipantId === before.myParticipantId)
      ) {
        void refreshAfterRemoval();
        return;
      }
      // 승계 알림에는 방장 전용 초대 정보가 없다. 승계 이전의 조회도 교체한다.
      if (
        event.type === "room.updated" &&
        event.data.room.hostParticipantId === before.myParticipantId &&
        before.room?.hostParticipantId !== before.myParticipantId
      ) {
        void syncRoomState();
        return;
      }
      if (
        !activeSync &&
        (event.type === "participant.joined" ||
          event.type === "participant.left" ||
          event.type === "participant.updated") &&
        ((event.type === "participant.left" &&
          event.data.participantId === before.room?.hostParticipantId) ||
          Object.keys(useRoomSession.getState().participants).length !==
            event.data.count)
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
  useRoomSession.setState((state) => {
    const participantVolumes = {
      ...state.participantVolumes,
      [participantId]: volume,
    };
    // 통역 장애 중 직접 조절한 음량도 복구 후 그대로 유지한다.
    const saved = state.savedAudioBeforeFallback;
    return {
      participantVolumes,
      savedAudioBeforeFallback: saved
        ? { ...saved, volumes: { ...saved.volumes, [participantId]: volume } }
        : null,
    };
  });
}

export function setRoomParticipantMuted(participantId: string, muted: boolean) {
  useRoomSession.setState(({ mutedParticipants }) => {
    const others = mutedParticipants.filter((id) => id !== participantId);
    return { mutedParticipants: muted ? [...others, participantId] : others };
  });
}

/**
 * 음성 명령 `set_volume`의 `scale`. 지금 음량에 비율(%)을 곱하고 전후 음량(%)을 돌려준다.
 * 조절할 상대가 방에 없으면 아무것도 바꾸지 않고 null을 돌려준다.
 */
export function scaleRoomParticipantVolume(
  participantId: string,
  percent: number,
) {
  return changeVolume(participantId, (before) => (before * percent) / 100);
}

function changeVolume(
  participantId: string,
  next: (before: number) => number,
): { before: number; after: number } | null {
  if (!isTeammate(participantId)) return null;
  const before =
    useRoomSession.getState().participantVolumes[participantId] ?? 100;
  const after = Math.min(200, Math.max(0, Math.round(next(before))));
  setRoomParticipantVolume(participantId, after);
  return { before, after };
}

function isTeammate(participantId: string) {
  const { participants, myParticipantId } = useRoomSession.getState();
  return (
    participantId !== myParticipantId &&
    Object.hasOwn(participants, participantId)
  );
}

// 원음 비율은 통화 쪽에 있고 통화가 이 파일을 불러 쓴다. 서로 부르지 않도록 함수를 넘겨받는다.
let setOriginal: ((lang: Lang, on: boolean) => boolean) | null = null;
export function onOriginalCommand(set: typeof setOriginal) {
  setOriginal = set;
}

// 저장하는 길이 이 파일을 불러 쓰므로 같은 방법으로 넘겨받는다. 저장됐으면 true로 끝난다.
let saveListenLang: ((lang: Lang) => Promise<boolean>) | null = null;
export function onListenCommand(save: typeof saveListenLang) {
  saveListenLang = save;
}

type Executed = { values: object | null; code: string | null };

function execute(command: ClientCommand): Executed | Promise<Executed> {
  const done = { values: null, code: null };
  if (command.name === "set_listen_lang") {
    if (!saveListenLang) return { values: null, code: "CLIENT_UNAVAILABLE" };
    return saveListenLang(command.listenLang).then((saved) =>
      saved ? done : { values: null, code: "RESULT_UNKNOWN" },
    );
  }
  // 나가면 이 연결도 끊기므로 받았다고 먼저 알린 뒤에 나간다.
  if (command.name === "create_room") return done;
  if (command.name === "set_original_audio") {
    if (!setOriginal) return { values: null, code: "CLIENT_UNAVAILABLE" };
    return setOriginal(command.lang, command.on)
      ? done
      : { values: null, code: "INVALID_REQUEST" };
  }
  const { participantId } = command;
  if (!isTeammate(participantId)) return { values: null, code: "NOT_FOUND" };
  if (command.name === "set_muted") {
    setRoomParticipantMuted(participantId, command.muted);
    return done;
  }
  const { mode, value } = command;
  const levels =
    mode === "scale"
      ? scaleRoomParticipantVolume(participantId, value)
      : changeVolume(participantId, () => value);
  const { mutedParticipants } = useRoomSession.getState();
  return {
    values: { ...levels, muted: mutedParticipants.includes(participantId) },
    code: null,
  };
}

function answerCommand(command: ClientCommand) {
  const { commandId } = command;
  const socket = activeSocket;
  const send = (result: object) =>
    socket?.send("client.command_result", result) ?? false;
  const reply = ({ values, code }: Executed) => ({
    command_id: commandId,
    ok: code === null,
    values,
    code,
    read_aloud: useReadAloud.getState().readAloud,
  });
  const earlier = commandResults.get(commandId);
  let result = earlier;
  if (!result) {
    const executed = execute(command);
    result =
      executed instanceof Promise ? executed.then(reply) : reply(executed);
    commandResults.set(commandId, result);
  }
  if (result instanceof Promise) {
    void result.then(send);
    return;
  }
  const told = send(result);
  if (earlier || command.name !== "create_room") return;
  // 서버가 모르는 채로 방에서 나가지 않는다.
  if (told) void moveToNewRoom(commandId, knownDraft(command.draft));
  else commandResults.delete(commandId);
}

/** 지금 방에서 나가고, 나간 것이 확인되면 RoomRealtime이 새 방을 만든다. */
async function moveToNewRoom(commandId: string, newRoom: RoomDraft) {
  const session = useSession.getState().current;
  if (!session) return;
  const generation = sessionGeneration;
  await leaveRoomSession(session, {
    newRoom,
    requestId: commandRequestId(commandId),
  });
  if (
    generation !== sessionGeneration ||
    useRoomSession.getState().leaveError === null
  )
    return;
  useRoomSession.setState((state) =>
    applyAgentReply(state, {
      commandId,
      state: "failed",
      name: "create_room",
      values: null,
      code: null,
      text: "지금 방에서 나가지 못해 새 방을 만들지 않았어요.",
    }),
  );
}

/** 여러 탭이 함께 실행해도 방이 하나만 생기도록 요청 ID를 명령 ID에서 만든다. */
function commandRequestId(commandId: string) {
  const id = commandId
    .replace(/^cmd_/, "")
    .replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
  return z.uuidv4().safeParse(id).data;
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
