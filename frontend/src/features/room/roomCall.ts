import { create } from "zustand";
import { ApiError } from "../../shared/api/client";
import { livekitUrl } from "../../shared/api/session";
import type { CallState, createLiveCall } from "../call/liveCall";
import {
  issueLiveKitToken,
  roomDetails,
  roomError,
  type RoomSession,
} from "./roomApi";
import { useRoomSession } from "./roomSession";
import { useSession } from "./session";
import type { Room } from "./useRoom";

type LiveCall = ReturnType<typeof createLiveCall>;
type Active = { live?: LiveCall; known: Set<string>; loadedAt: number };

const PARTICIPANTS_RETRY_MS = 5000;
const idle = { call: null, connecting: false, error: "" };

/** 화면을 옮기면 방 화면이 사라지므로 통화는 화면 밖에 둔다. `call`은 연결된 동안에만 있다. */
export const useRoomCall = create<{
  call: CallState | null;
  connecting: boolean;
  error: string;
}>(() => idle);

/** 통화 중이거나 끊김을 안내하는 동안에는 시연용 통화를 함께 보여 주지 않는다. */
export const hidesDemoCall = (s: { call: CallState | null; error: string }) =>
  !!s.call || !!s.error;

let active: Active | null = null;

function end(error = "") {
  const live = active?.live;
  active = null;
  useRoomCall.setState({ ...idle, error });
  void live?.leave();
}

// 방이 끝났거나 다른 방에 들어가면 이전 방의 마이크와 소리를 남기지 않는다.
useSession.subscribe(({ current }, { current: previous }) => {
  if (current?.participantId !== previous?.participantId) end();
});

function speakers(room: Room) {
  return room.participants.map((p) => ({
    participantId: p.id,
    speakLang: p.speakLang,
  }));
}

export async function joinRoomCall(session: RoomSession, room: Room) {
  if (active) return;
  const mine: Active = {
    known: new Set(room.participants.map((p) => p.id)),
    loadedAt: -Infinity,
  };
  active = mine;
  useRoomCall.setState({ ...idle, connecting: true });
  try {
    // LiveKit은 크므로 통화할 때만 내려받는다.
    const [{ createLiveCall }, token] = await Promise.all([
      import("../call/liveCall"),
      issueLiveKitToken(session),
    ]);
    if (active !== mine) return;
    let joined = false;
    const onChange = (call: CallState) => {
      if (active !== mine || !joined) return;
      if (call.connection === "disconnected") {
        end("통화가 끊겼어요. 다시 연결해 주세요.");
        return;
      }
      const { call: before, error } = useRoomCall.getState();
      const connected = call.connection === "connected";
      // 다시 연결되면 연결을 기다리라는 안내를 지운다.
      const recovered = connected && before?.connection !== "connected";
      useRoomCall.setState({
        call,
        connecting: false,
        error: recovered ? "" : error,
      });
      const ids = Object.keys(call.volumes);
      if (ids.some((id) => !mine.known.has(id)))
        void loadParticipants(mine, ids);
    };
    mine.live = createLiveCall(
      {
        participantId: session.participantId,
        listenLang: room.listenLang,
        interpretationOn: room.interpretationOn,
      },
      speakers(room),
      onChange,
    );
    await mine.live.join(livekitUrl(), token);
    joined = true;
    // 연결하는 동안의 변화는 화면에 알리지 않았으므로 지금 상태를 한 번 알린다.
    mine.live.setParticipants(speakers(room));
  } catch (error) {
    if (active !== mine) return;
    end(
      error instanceof ApiError
        ? roomError(error)
        : "통화에 연결하지 못했어요. 네트워크를 확인하고 다시 시도해 주세요.",
    );
  }
}

/** 방 화면이 닫혀 있어도 새로 들어온 사람의 언어를 알아야 하므로 화면의 조회에 기대지 않는다. */
async function loadParticipants(mine: Active, ids: string[]) {
  // 방 실시간 알림으로 모두의 언어를 이미 받았으면 조회하지 않는다.
  const joined = useRoomSession.getState().participants;
  if (ids.every((id) => joined[id])) {
    mine.known = new Set(Object.keys(joined));
    mine.live?.setParticipants(Object.values(joined));
    return;
  }
  const session = useSession.getState().current;
  if (!session || performance.now() - mine.loadedAt < PARTICIPANTS_RETRY_MS)
    return;
  mine.loadedAt = performance.now();
  try {
    const { participants } = await roomDetails(
      session,
      AbortSignal.timeout(10000),
    );
    if (active !== mine) return;
    mine.known = new Set(participants.map((p) => p.participantId));
    mine.live?.setParticipants(participants);
  } catch {
    // 통화 상태가 1초마다 갱신되므로 다시 조회한다. 그동안 이 사람은 원음으로 들린다.
  }
}

export async function setRoomMicrophone(on: boolean) {
  const mine = active;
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

/** 브라우저가 막은 소리는 버튼을 누른 순간에만 켤 수 있다. */
export function startRoomSound() {
  void active?.live?.startSound();
}

/** 음성 연결만 끊고 남은 오류 안내도 지운다. 방에는 계속 참여한다. */
export function leaveRoomCall() {
  end();
}
