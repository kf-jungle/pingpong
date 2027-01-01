import { create } from "zustand";
import type { RoomSession } from "../room/roomApi";
import { collectRoomVoice, useRoomCall } from "../room/roomCall";
import { refreshRoomSession, useRoomSession } from "../room/roomSession";
import { useSession } from "../room/session";
import {
  beginAutomatic,
  endAutomatic,
  requestVoice,
  selection,
} from "./roomVoiceApi";
import { readOrChangeVoice } from "./roomVoiceSession";
import { forgetSample, readVoiceProfile, restoreAccountVoice } from "./sample";
import { putRecording } from "./voiceApi";

type Phase = "idle" | "starting" | "collecting" | "preparing" | "stopping";
type State = {
  phase: Phase;
  seconds: number;
  issue: string;
  revision: number;
};
const idle: State = { phase: "idle", seconds: 0, issue: "", revision: 0 };
export const useEnrollment = create<State>(() => idle);

let attempt: AbortController | null = null;
function sameSession(session: RoomSession) {
  const current = useSession.getState().current;
  return (
    current?.entry?.session === session &&
    current.participantId === session.participantId &&
    current.roomId === session.roomId &&
    current.roomToken === session.roomToken
  );
}

function inactiveRoom() {
  const room = useRoomSession.getState();
  return (
    room.leaving || room.left || room.removedByHost || !!room.authErrorCode
  );
}

// 패널이 닫혀도 방은 계속 연결된다. 화면 수명이 아니라 권한과 방의 수명에 맞춘다.
useSession.subscribe(({ current }, { current: old }) => {
  if (
    current?.entry?.session !== old?.entry?.session ||
    (current?.entry?.session && !sameSession(current.entry.session))
  ) {
    attempt?.abort();
    attempt = null;
    useEnrollment.setState(idle);
  } else if (
    (old?.entry?.consent.voiceEnrollment &&
      !current?.entry?.consent.voiceEnrollment) ||
    (old?.entry?.consent.aiProcessing && !current?.entry?.consent.aiProcessing)
  ) {
    attempt?.abort();
  }
});

function finish(session: RoomSession, issue: string) {
  if (!sameSession(session)) return;
  attempt = null;
  useEnrollment.setState(({ revision }) => ({
    ...idle,
    issue,
    revision: revision + 1,
  }));
  void refreshRoomSession();
}

const cancelError =
  "등록 취소를 확인하지 못했어요. 연결을 확인하고 다시 꺼 주세요.";

async function discard(session: RoomSession, id: string) {
  const remove = () => endAutomatic(session, id, "cancel");
  const result = sameSession(session)
    ? await readOrChangeVoice(session, remove, () => requestVoice(session))
    : await remove();
  if (result.id === id) throw new Error("STILL_ACTIVE");
  // 같은 참여자로 열어 둔 다른 탭에서도 수집을 즉시 멈춘다.
  forgetSample(id, "deleted");
}

export async function stopEnrollment(session: RoomSession, id?: string | null) {
  if (!sameSession(session)) return;
  if (attempt) {
    useEnrollment.setState({ phase: "stopping" });
    attempt.abort();
    return;
  }
  if (!id || useEnrollment.getState().phase !== "idle") return;
  useEnrollment.setState({ phase: "stopping", issue: "" });
  try {
    await discard(session, id);
    finish(session, "");
  } catch {
    finish(session, cancelError);
  }
}

// 서버에 기록된 입장 선택만 사용한다. 같은 통화의 음소거 해제나 패널 재진입은 재시도가 아니다.
const checked = new WeakSet<RoomSession>();
export async function applyEntryVoice(
  session: RoomSession,
  signal: AbortSignal,
) {
  if (
    checked.has(session) ||
    !sameSession(session) ||
    signal.aborted ||
    inactiveRoom() ||
    !useSession.getState().current?.entry?.consent.aiProcessing ||
    !useRoomCall.getState().call?.micOn
  )
    return;
  try {
    const status = await requestVoice(session, undefined, signal);
    if (signal.aborted || !sameSession(session) || inactiveRoom()) return;
    if (!status.pending || !status.aiConsent || status.id || status.enabled) {
      checked.add(session);
      return;
    }
    const profile = await readVoiceProfile();
    if (
      signal.aborted ||
      !sameSession(session) ||
      inactiveRoom() ||
      !useRoomCall.getState().call?.micOn ||
      checked.has(session)
    )
      return;
    checked.add(session);
    if (profile.user_id ? !profile.auto_voice : !status.voiceConsent) return;
    if (profile.user_id && profile.voice_sample_id) {
      await selection(session, signal, {
        id: profile.voice_sample_id,
        enabled: true,
        grant: true,
        fromEntry: true,
      });
      if (sameSession(session)) {
        useEnrollment.setState((s) => ({ revision: s.revision + 1 }));
        void refreshRoomSession();
      }
      return;
    }
    await startEnrollment(session, profile.user_id, true);
  } catch {
    if (!signal.aborted && sameSession(session) && !inactiveRoom()) {
      checked.add(session);
      useEnrollment.setState({
        issue:
          "내 목소리 설정을 확인하지 못했어요. 기본 목소리로 통역을 계속해요.",
      });
    }
  }
}

export async function startEnrollment(
  session: RoomSession,
  owner?: string | null,
  fromEntry = false,
) {
  const call = useRoomCall.getState().call;
  if (
    !sameSession(session) ||
    !useSession.getState().current?.entry?.consent.aiProcessing ||
    inactiveRoom() ||
    useEnrollment.getState().phase !== "idle" ||
    call?.connection !== "connected" ||
    !call.micOn
  )
    return;
  const controller = new AbortController();
  const { signal } = controller;
  attempt = controller;
  let id: string | undefined;
  let issue = "";
  useEnrollment.setState({ phase: "starting", seconds: 0, issue: "" });
  const offCall = useRoomCall.subscribe(({ call }) => {
    if (call?.connection !== "connected") controller.abort();
  });
  const offRoom = useRoomSession.subscribe(() => {
    if (inactiveRoom()) controller.abort();
  });
  try {
    // 발급과 동의 변경만 동의 큐에 넣는다. 녹음이나 합성을 기다리는 동안에도 철회할 수 있다.
    const grant = await readOrChangeVoice<{
      id: string | null;
      voiceConsent: boolean;
      target?: Awaited<ReturnType<typeof beginAutomatic>>;
    }>(
      session,
      async () => {
        signal.throwIfAborted();
        const target = await beginAutomatic(session, owner, fromEntry);
        id = target.id;
        return { id, voiceConsent: true, target };
      },
      () => requestVoice(session),
    );
    signal.throwIfAborted();
    if (!grant.target || !id) throw new Error("NO_GRANT");
    useEnrollment.setState({ phase: "collecting" });
    const clip = await collectRoomVoice(session, signal, (seconds) => {
      if (!signal.aborted) useEnrollment.setState({ seconds });
    });
    signal.throwIfAborted();
    useEnrollment.setState({ phase: "preparing" });
    // 수집 도중 다른 기기에서 철회했거나 세션이 바뀌었다면 파일을 전송하지 않는다.
    const check = await requestVoice(session, undefined, signal);
    if (
      !check.automatic ||
      !check.aiConsent ||
      !check.voiceConsent ||
      check.id !== id ||
      check.state !== "collecting"
    )
      throw new Error("NO_GRANT");
    signal.throwIfAborted();
    await putRecording(grant.target, clip, signal);
    const result = await endAutomatic(session, id, "complete", signal);
    signal.throwIfAborted();
    if (
      result.automatic !== !owner ||
      result.id !== id ||
      !result.enabled ||
      result.state !== "ready" ||
      !result.voiceConsent ||
      !result.aiConsent
    )
      throw new Error("NOT_READY");
    if (owner)
      void restoreAccountVoice(owner).catch(() => {
        // 방에서의 사용 상태는 이미 서버에서 확인했다. 다음 화면 복귀 때 다시 조회한다.
      });
  } catch (error) {
    if (!signal.aborted)
      issue =
        error instanceof DOMException &&
        error.name === "TimeoutError" &&
        useEnrollment.getState().phase === "collecting"
          ? "깨끗한 목소리가 3초 모이지 않았어요. 기본 목소리로 통역을 계속해요."
          : "목소리를 등록하지 못했어요. 기본 목소리로 통역을 계속해요.";
    if (id) {
      if (sameSession(session)) useEnrollment.setState({ phase: "stopping" });
      try {
        await discard(session, id);
      } catch {
        issue = cancelError;
      }
    }
  } finally {
    offRoom();
    offCall();
    if (attempt === controller) finish(session, issue);
  }
}
