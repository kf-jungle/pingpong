import { create } from "zustand";
import { ApiError } from "../../shared/api/client";
import { livekitUrl } from "../../shared/api/session";
import { useAudio } from "../call/audioSettings";
import type { CallState, createLiveCall } from "../call/liveCall";
import { listenForTalkKey } from "../call/pushToTalk";
import {
  captureScreen,
  stopCapture,
  type ScreenCapture,
  type ShareSettings,
} from "../call/screenShare";
import {
  issueLiveKitToken,
  updateCallState,
  roomError,
  type RoomSession,
} from "./roomApi";
import {
  onOriginalCommand,
  refreshRoomForCall,
  refreshRoomSession,
  useRoomSession,
  type RoomSessionState,
} from "./roomSession";
import type { Lang } from "./roomSchemas";
import { useSession } from "./session";
import type { Room } from "./useRoom";

type LiveCall = ReturnType<typeof createLiveCall>;
type Active = {
  live?: LiveCall;
  sid?: string;
  known: Set<string>;
  loadedAt: number;
};

const PARTICIPANTS_RETRY_MS = 5000;
const DISCONNECT_RETRY_MS = 600;
// 음성 명령에는 비율이 없다. 통역음이 묻히지 않을 만큼만 원음을 함께 들려준다.
const ORIGINAL_AUDIO_PERCENT = 30;
const idle = {
  call: null,
  connecting: false,
  leftCall: false,
  restoring: false,
  error: "",
  retryStatus: null,
  sharePending: false,
  shareNotice: "",
};

/** 화면을 옮기면 방 화면이 사라지므로 통화는 화면 밖에 둔다. `call`은 연결된 동안에만 있다. */
export const useRoomCall = create<{
  call: CallState | null;
  interpretationVolume: number;
  // 통역음과 함께 들을 원음의 비율(%). 말하는 언어별로 이 기기에만 적용한다.
  originalVolumes: Partial<Record<Lang, number>>;
  // 통역을 끄면 서버에 저장되기 전에도, 저장에 실패해도 내 기기에서는 원음으로 듣는다. 다시 켜기가 저장되면 푼다.
  originalOnly: boolean;
  connecting: boolean;
  leftCall: boolean;
  // 연결 전 취소도 한 번의 시도다. 방 세션이 바뀔 때만 초기화한다.
  callAttempted: boolean;
  restoring: boolean;
  error: string;
  retryStatus: (() => void) | null;
  /** 화면을 고르거나 보내기 시작하는 중인지 */
  sharePending: boolean;
  /** 화면 공유 안내. 통화 오류와 섞이면 통화가 끊긴 것으로 보인다. */
  shareNotice: string;
  shareVolume: number;
}>(() => ({
  ...idle,
  shareVolume: 100,
  callAttempted: false,
  interpretationVolume: 100,
  originalVolumes: {},
  originalOnly: false,
}));

declare global {
  interface Window {
    pingpongOverlay?: (state: unknown) => void;
  }
}

if (
  typeof window !== "undefined" &&
  (window.pingpongOverlay || window.pingpongDesktop)
) {
  useRoomCall.subscribe(({ call }, previous) => {
    if (call === previous.call) return;
    try {
      if (!!call !== !!previous.call) window.pingpongDesktop?.call(!!call);
      window.pingpongOverlay?.(
        call?.overlay
          ? {
              ...call.overlay,
              mic: call.micOn,
              status:
                call.connection === "connected"
                  ? call.interpretation
                  : "reconnecting",
            }
          : null,
      );
    } catch {
      // 오버레이 전송 실패가 통화 상태 갱신을 중단하지 않게 한다.
      console.warn("오버레이 표시를 건너뜁니다.");
    }
  });
}

// 음성까지 끊긴 재연결에서는 키를 확인하지 않는다. 신호만 잠깐 끊기면 말이 그대로 전달되므로 유지한다.
useRoomCall.subscribe(({ call }) =>
  listenForTalkKey(
    !!call?.micOn &&
      (call.connection === "connected" ||
        call.connection === "signalReconnecting"),
  ),
);

/** 통화 중이거나 끊김을 안내하는 동안에는 시연용 통화를 함께 보여 주지 않는다. */
export const hidesDemoCall = (s: { call: CallState | null; error: string }) =>
  !!s.call || !!s.error;

let active: Active | null = null;

// 복귀 중에는 새 통화 연결을 확인할 때까지 통화 종료 요청을 보류한다.
// 확인 요청이 실패하면 재시도와 로컬 통화 종료를 모두 허용한다.
export function awaitingCallRestore(
  s: ReturnType<typeof useRoomCall.getState>,
) {
  return s.restoring && !s.retryStatus;
}

/** 이유가 사라지면 지우거나, 반대로 계속 남겨야 하는 공유 안내 */
export const shareNotices = {
  ended: "화면 공유가 끝났어요.",
  waiting: "통화에 다시 연결된 뒤 공유해 주세요.",
  silent:
    "소리 없이 공유하고 있어요. 소리도 보내려면 다시 공유하면서 브라우저 창에서 소리를 켜 주세요.",
};

function end(error = "", restoring = false, leftCall = false) {
  const live = active?.live;
  active = null;
  useRoomCall.setState({
    ...idle,
    leftCall,
    restoring,
    error: restoring ? "통화가 끊겼어요. 다시 연결해 주세요." : error,
  });
  void live?.leave();
}

// 방이 끝났거나 다른 방에 들어가면 이전 방의 마이크와 소리를 남기지 않는다.
useSession.subscribe(({ current }, { current: previous }) => {
  if (
    current?.roomToken !== previous?.roomToken ||
    current?.participantId !== previous?.participantId ||
    current?.roomId !== previous?.roomId
  ) {
    end();
    useRoomCall.setState({
      callAttempted: false,
      interpretationVolume: 100,
      originalVolumes: {},
      originalOnly: false,
      shareVolume: 100,
    });
    // 이전 방에서 끈 듣기가 남으면 새 방에서 고장으로 보인다.
    useAudio.setState({ deafened: false });
  }
});

// 이전 화면의 권한이 끝나면 재입장 안내가 남아 있어도 송출과 수신은 중단한다.
useRoomSession.subscribe((state, previous) => {
  const { authErrorCode, leaving, mySettings, participants } = state;
  if (authErrorCode && active) end();
  else if (leaving && !previous.leaving && active) {
    void setRoomMicrophone(false);
    stopRoomShare();
  }
  // 다시 연결하는 동안의 빈 명단을 넘기면 상대의 언어를 몰라 통역음과 원음이 함께 들린다.
  if (active && state.room && participants !== previous.participants) {
    active.known = new Set(Object.keys(participants));
    active.live?.setParticipants(Object.values(participants));
  }
  if (
    state.participantVolumes !== previous.participantVolumes ||
    state.mutedParticipants !== previous.mutedParticipants
  )
    active?.live?.setParticipantVolumes(audibleVolumes(state));
  if (!mySettings) return;
  if (mySettings.listenLang !== previous.mySettings?.listenLang)
    active?.live?.setListenLang(mySettings.listenLang);
  if (mySettings.interpretationOn !== previous.mySettings?.interpretationOn)
    active?.live?.setInterpretationEnabled(
      mySettings.interpretationOn && !useRoomCall.getState().originalOnly,
    );
});

function audibleVolumes(state: RoomSessionState) {
  return {
    ...state.participantVolumes,
    ...Object.fromEntries(state.mutedParticipants.map((id) => [id, 0])),
  };
}

// 통화에 연결하는 동안 방 명단이 바뀔 수 있어 최신 명단을 먼저 쓴다.
function latestSpeakers(room: Room) {
  const state = useRoomSession.getState();
  return state.room && state.myParticipantId === room.myId
    ? Object.values(state.participants)
    : speakers(room);
}

function speakers(room: Room) {
  return room.participants.map((p) => ({
    participantId: p.id,
    nickname: p.nickname,
    ...(p.avatarUrl ? { avatarUrl: p.avatarUrl } : {}),
    speakLang: p.speakLang,
  }));
}

// 통화 시작 직후 나가더라도 두 상태 변경은 같은 순서로 보낸다.
let statusRequest = Promise.resolve();
function reportCall(
  session: RoomSession,
  target: "call" | "room",
  sid: string,
) {
  const current = () =>
    useSession.getState().current?.roomToken === session.roomToken &&
    !useRoomSession.getState().authErrorCode;
  const applicable = () =>
    current() && (target === "call" ? active?.sid === sid : !active);
  function send(retry: boolean) {
    useRoomCall.setState({ retryStatus: null });
    statusRequest = statusRequest
      .then(async () => {
        if (!current()) return;
        if (retry) {
          await refreshRoomSession();
          if (!applicable()) return;
        }
        const version = useRoomSession.getState().sessionVersion;
        if (version === null) throw new ApiError("ROOM_SESSION_CHANGED", 409);
        const next = await updateCallState(session, target, sid, version);
        if (applicable()) useRoomCall.setState({ restoring: false });
        if (current())
          useRoomSession.setState((s) => ({
            sessionVersion: Math.max(s.sessionVersion ?? 0, next),
          }));
      })
      .catch((error: unknown) => {
        if (!applicable()) return;
        if (
          error instanceof ApiError &&
          (error.status === 401 || error.status === 403)
        ) {
          end(roomError(error));
          void refreshRoomSession();
          return;
        }
        if (
          !retry &&
          error instanceof ApiError &&
          (error.code === "ROOM_SESSION_CHANGED" ||
            (target === "room" && error.code === "ROOM_SESSION_UNAVAILABLE"))
        ) {
          if (target === "call") send(true);
          else {
            // 로컬에서 끊은 직후에는 LiveKit에 아직 연결이 보일 수 있다.
            // 대기 중 새 통화 보고가 시작되면 이전 종료 요청을 다시 보내지 않는다.
            const pending = statusRequest;
            setTimeout(() => {
              if (pending === statusRequest && applicable()) send(true);
            }, DISCONNECT_RETRY_MS);
          }
          return;
        }
        useRoomCall.setState({
          retryStatus: () => {
            if (applicable()) send(true);
          },
        });
      });
  }
  send(false);
}

export async function joinRoomCall(
  session: RoomSession,
  room: Room,
  resumedToken?: string,
) {
  if (active) return;
  const mine: Active = {
    known: new Set(room.participants.map((p) => p.id)),
    loadedAt: -Infinity,
  };
  active = mine;
  const restoring = !!resumedToken || useRoomCall.getState().restoring;
  useRoomCall.setState({
    ...idle,
    callAttempted: true,
    connecting: true,
    restoring,
  });
  try {
    // LiveKit은 크므로 통화할 때만 내려받는다.
    const [{ createLiveCall }, token] = await Promise.all([
      import("../call/liveCall"),
      resumedToken ?? issueLiveKitToken(session),
    ]);
    if (active !== mine) return;
    let joined = false;
    const onChange = (call: CallState) => {
      if (active !== mine || !joined) return;
      if (call.connection === "disconnected") {
        end("통화가 끊겼어요. 다시 연결해 주세요.", !!mine.sid || restoring);
        return;
      }
      const { call: before, error, shareNotice } = useRoomCall.getState();
      // 스스로 끝낸 경우에는 끝낸 쪽에서 안내를 지운다.
      const shareEnded =
        (before?.sharing && !call.sharing) ||
        (before?.watching && !call.watching);
      const connected = call.connection === "connected";
      // 다시 연결되면 연결을 기다리라는 안내를 지운다.
      const recovered = connected && before?.connection !== "connected";
      const newShare = call.shares?.some((id) => !before?.shares?.includes(id));
      const outdated =
        (connected && shareNotice === shareNotices.waiting) ||
        (newShare && shareNotice === shareNotices.ended);
      useRoomCall.setState({
        call,
        connecting: false,
        error: recovered ? "" : error,
        shareNotice: shareEnded
          ? shareNotices.ended
          : outdated
            ? ""
            : shareNotice,
      });
      if (
        connected &&
        call.participantSid &&
        (recovered || mine.sid !== call.participantSid)
      ) {
        mine.sid = call.participantSid;
        reportCall(session, "call", call.participantSid);
      }
      const ids = Object.keys(call.volumes);
      if (ids.some((id) => !mine.known.has(id)))
        void loadParticipants(mine, ids);
    };
    const settings = useRoomSession.getState().mySettings ?? room;
    const { originalOnly, originalVolumes, interpretationVolume, shareVolume } =
      useRoomCall.getState();
    mine.live = createLiveCall(
      {
        participantId: session.participantId,
        listenLang: settings.listenLang,
        interpretationOn: settings.interpretationOn && !originalOnly,
      },
      latestSpeakers(room),
      onChange,
    );
    mine.live.setParticipantVolumes(audibleVolumes(useRoomSession.getState()));
    mine.live.setOriginalVolumes(originalVolumes);
    mine.live.setInterpretationVolume(interpretationVolume);
    mine.live.setShareVolume(shareVolume);
    await mine.live.join(livekitUrl(), token);
    joined = true;
    // 연결하는 동안의 변화는 화면에 알리지 않았으므로 지금 상태를 한 번 알린다.
    mine.live.setParticipants(latestSpeakers(room));
  } catch (error) {
    if (active !== mine) return;
    end(
      error instanceof ApiError
        ? roomError(error)
        : "통화에 연결하지 못했어요. 네트워크를 확인하고 다시 시도해 주세요.",
      restoring,
    );
  }
}

// 실시간 알림을 놓쳤을 때만 방 세션을 통해 명단을 보충한다.
async function loadParticipants(mine: Active, ids: string[]) {
  const session = useSession.getState().current;
  if (!session) return;
  let state = useRoomSession.getState();
  if (ids.some((id) => !state.participants[id])) {
    if (performance.now() - mine.loadedAt < PARTICIPANTS_RETRY_MS) return;
    const pending = refreshRoomForCall();
    if (!pending) return;
    mine.loadedAt = performance.now();
    await pending;
    // 재접속·권한 변경 중 취소된 응답 대신 현재 방 세션의 명단만 사용한다.
    if (
      active !== mine ||
      useSession.getState().current?.roomToken !== session.roomToken
    )
      return;
    state = useRoomSession.getState();
    if (state.syncErrorCode) return;
  }
  if (
    !state.room ||
    state.authErrorCode ||
    state.roomId !== session.roomId ||
    state.myParticipantId !== session.participantId
  )
    return;
  mine.known = new Set(Object.keys(state.participants));
  mine.live?.setParticipants(Object.values(state.participants));
}

export function setRoomOriginalOnly(originalOnly: boolean) {
  useRoomCall.setState({ originalOnly });
  active?.live?.setInterpretationEnabled(
    !originalOnly && !!useRoomSession.getState().mySettings?.interpretationOn,
  );
}

export function setRoomOriginalVolume(lang: Lang, percent: number) {
  const originalVolumes = {
    ...useRoomCall.getState().originalVolumes,
    [lang]: percent,
  };
  useRoomCall.setState({ originalVolumes });
  active?.live?.setOriginalVolumes(originalVolumes);
}

/** 음성 명령 `set_original_audio`. 이미 고른 비율이 있으면 켜도 바꾸지 않는다. */
export function setOriginalAudio(lang: Lang, on: boolean) {
  const current = useRoomCall.getState().originalVolumes[lang] || 0;
  setRoomOriginalVolume(lang, on ? current || ORIGINAL_AUDIO_PERCENT : 0);
}
onOriginalCommand((lang, on) => {
  // 통역을 끄면 원음만 들려서, 원음 비율을 바꿔도 들리는 소리는 그대로다.
  if (
    useRoomCall.getState().originalOnly ||
    useRoomSession.getState().mySettings?.interpretationOn === false
  )
    return false;
  setOriginalAudio(lang, on);
  return true;
});

export function setRoomInterpretationVolume(percent: number) {
  useRoomCall.setState({ interpretationVolume: percent });
  active?.live?.setInterpretationVolume(percent);
}

export async function wakeRoomAgent() {
  const mine = active?.live;
  const call = useRoomCall.getState().call;
  if (!mine || call?.connection !== "connected" || !call.micOn)
    return "unavailable";
  const response = await mine.wakeAgent();
  if (
    mine !== active?.live ||
    call.participantSid !== useRoomCall.getState().call?.participantSid
  )
    return "unavailable";
  return response;
}

export async function setRoomMicrophone(on: boolean) {
  const mine = active;
  if (on && useRoomSession.getState().leaving) return;
  // 다시 연결하는 중에 켜면 SDK가 한참 기다리다 실패해 권한 문제처럼 보인다.
  if (on && useRoomCall.getState().call?.connection !== "connected") {
    useRoomCall.setState({
      error: "통화에 다시 연결된 뒤 마이크를 켜 주세요.",
    });
    return;
  }
  useRoomCall.setState({ error: "" });
  try {
    await mine?.live?.setMicrophone(on);
  } catch {
    if (active === mine)
      useRoomCall.setState({
        error:
          "마이크를 켜지 못했어요. 마이크 연결과 브라우저 권한을 확인해 주세요. 상대 목소리는 계속 들을 수 있어요.",
      });
  }
}

// 지금 진행하는 공유. 고르거나 보내는 사이에 취소하면 비운다.
let shareAttempt: symbol | undefined;

/** 화면을 고르고 공유한다. 시작했으면 true다. 실패하거나 취소해도 통화는 그대로 둔다. */
export async function startRoomShare(settings: ShareSettings) {
  const mine = active;
  const { call, sharePending } = useRoomCall.getState();
  if (sharePending || call?.sharing || useRoomSession.getState().leaving)
    return false;
  if (!mine?.live || call?.connection !== "connected") {
    useRoomCall.setState({ shareNotice: shareNotices.waiting });
    return false;
  }
  const attempt = (shareAttempt = Symbol());
  useRoomCall.setState({ sharePending: true, shareNotice: "" });
  let capture: ScreenCapture | undefined;
  try {
    capture = await captureScreen(settings);
    // 고르는 사이에 취소했거나 통화나 방에서 나갔으면 아무것도 보내지 않는다.
    if (
      active !== mine ||
      shareAttempt !== attempt ||
      useRoomSession.getState().leaving
    ) {
      stopCapture(capture);
      return false;
    }
    const withAudio = await mine.live.startShare(capture);
    if (active !== mine || !useRoomCall.getState().call?.sharing) return false;
    if (settings.audio && !withAudio)
      useRoomCall.setState({ shareNotice: shareNotices.silent });
    return true;
  } catch {
    if (active === mine && shareAttempt === attempt)
      useRoomCall.setState({
        // 브라우저는 취소와 권한 거부를 같은 오류로 알린다.
        shareNotice: capture
          ? "화면을 보내지 못했어요. 통화는 그대로예요. 다시 시도해 주세요."
          : "공유를 시작하지 않았어요. 권한을 막았다면 브라우저와 시스템 설정을 확인해 주세요.",
      });
    return false;
  } finally {
    if (active === mine) useRoomCall.setState({ sharePending: false });
  }
}

/** 공유를 끝낸다. 아직 고르거나 보내는 중이면 시작하지 않게 한다. */
export function stopRoomShare() {
  shareAttempt = undefined;
  void active?.live?.stopShare();
  useRoomCall.setState({ shareNotice: "" });
}

export function watchRoomShare(participantId?: string) {
  active?.live?.watch(participantId);
  useRoomCall.setState({ shareNotice: "" });
}

export function setRoomScreen(element: HTMLVideoElement | null) {
  active?.live?.setScreen(element);
}

export function setRoomShareVolume(percent: number) {
  useRoomCall.setState({ shareVolume: percent });
  active?.live?.setShareVolume(percent);
}

/** 브라우저가 막은 소리는 버튼을 누른 순간에만 켤 수 있다. */
export function startRoomSound() {
  void active?.live?.startSound();
}

export function collectRoomVoice(
  session: RoomSession,
  signal: AbortSignal,
  progress: (seconds: number) => void,
) {
  if (
    !active?.live ||
    useSession.getState().current?.entry?.session !== session
  )
    throw new Error("CALL_CHANGED");
  return active.live.collectVoice(signal, progress);
}

/** 음성 연결만 끊고 남은 오류 안내도 지운다. 방에는 계속 참여한다. */
export function leaveRoomCall() {
  if (awaitingCallRestore(useRoomCall.getState())) return;
  const session = useSession.getState().current;
  const sid = active?.sid;
  // 오류 안내만 닫거나 연결을 취소한 경우에는 통화 참여 이력을 만들지 않는다.
  end("", false, !!useRoomCall.getState().call);
  if (session && sid) reportCall(session, "room", sid);
}
