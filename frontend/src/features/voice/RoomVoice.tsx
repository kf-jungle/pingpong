import { useState, useEffect, useRef } from "react";
import { z } from "zod";
import type { RoomSession } from "../room/roomApi";
import { useRoomConsentEntry } from "../room/session";
import { useRoomSession } from "../room/roomSession";
import { ApiError } from "../../shared/api/client";
import { voiceFetch } from "./voiceApi";
import { useReadySample, useSample } from "./sample";
import { readOrChangeVoice } from "./roomVoiceSession";

const status = z
  .object({
    voice_sample_id: z.string().nullable(),
    voice_clone_on: z.boolean(),
    voice_sample_consent: z.boolean(),
    ai_processing_consent: z.boolean(),
    transcript_consent: z.boolean(),
    state: z.enum(["none", "ready", "collecting", "failed"]),
  })
  .transform((s) => ({
    id: s.voice_sample_id,
    enabled: s.voice_clone_on,
    state: s.state,
    voiceConsent: s.voice_sample_consent,
    aiConsent: s.ai_processing_consent,
    transcript: s.transcript_consent,
  }));

type VoiceChange = { id: string | null; enabled: boolean; grant: boolean };

async function requestVoice(
  session: RoomSession,
  change?: VoiceChange,
  signal?: AbortSignal,
) {
  const timeout = AbortSignal.timeout(10000);
  const path =
    "/api/v1/rooms/" +
    encodeURIComponent(session.roomId) +
    "/participants/me/voice-sample";
  const response = await voiceFetch(path, {
    method: change ? "PUT" : "GET",
    headers: {
      Authorization: "Bearer " + session.roomToken,
      "Content-Type": "application/json",
    },
    body: change
      ? JSON.stringify({
          voice_sample_id: change.id,
          voice_clone_on: change.enabled,
          grant_voice_consent: change.grant,
        })
      : undefined,
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    cache: "no-store",
  });
  if (!response.ok) throw new ApiError("VOICE_SELECTION", response.status);
  const result = status.parse(await response.json());
  signal?.throwIfAborted();
  return result;
}

function selection(
  session: RoomSession,
  signal: AbortSignal,
  change?: VoiceChange,
) {
  // 화면이 닫혀도 이미 요청한 저장은 세션의 동의 큐에서 끝까지 처리한다.
  if (change)
    return readOrChangeVoice(
      session,
      () => requestVoice(session, change),
      () => requestVoice(session),
    );
  return readOrChangeVoice(session, () => {
    signal.throwIfAborted();
    return requestVoice(session, undefined, signal);
  });
}

export function RoomVoice() {
  const sample = useSample();
  const ready = useReadySample();
  const entry = useRoomConsentEntry("room");
  if (!entry?.session) return <p className="h2">기본 목소리 사용 중</p>;
  return (
    <RoomControls
      session={entry.session}
      consented={entry.consent.voiceEnrollment}
      ready={!!sample && sample === ready}
      key={JSON.stringify([entry.session.roomToken, sample])}
    />
  );
}

function RoomControls({
  session,
  consented,
  ready,
}: {
  session: RoomSession;
  consented: boolean;
  ready: boolean;
}) {
  const sample = useSample();
  const clone = useRoomSession((s) =>
    s.roomId === session.roomId && s.myParticipantId === session.participantId
      ? s.voiceCloneStatus
      : null,
  );
  const pending = useRef<AbortController | null>(null);
  const [current, setCurrent] = useState<z.infer<typeof status>>();
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [busy, setBusy] = useState(false);
  // 다른 탭에서 동의를 철회한 뒤에는 이전 방 설정을 사용하지 않는다.
  const revoked = Boolean(current?.voiceConsent && !consented);

  useEffect(() => {
    const controller = new AbortController();

    pending.current = controller;
    selection(session, controller.signal)
      .then((s) => {
        if (!controller.signal.aborted) {
          setError("");
          setCurrent(s);
        }
      })
      .catch((e) => {
        if (controller.signal.aborted) return;
        setCurrent(undefined);
        setError(
          e instanceof ApiError && e.status === 401
            ? "입장 정보가 만료됐어요. 다시 입장해 주세요."
            : "방 설정을 확인할 수 없어요.",
        );
      });
    return () => {
      controller.abort();
      pending.current?.abort();
    };
  }, [session, sample, revoked, retry]);

  const cloneState =
    clone && clone.voiceSampleId === current?.id ? clone.state : current?.state;
  const selectedId =
    sample ??
    (cloneState === "ready" && current?.voiceConsent ? current.id : null);
  const canEnable =
    current?.aiConsent &&
    (ready || (cloneState === "ready" && current.id === selectedId));

  async function toggle() {
    if (!current || busy || revoked) return;
    pending.current?.abort();
    setBusy(true);
    setError("");
    const enabled = !current.enabled;
    const controller = new AbortController();
    pending.current = controller;
    try {
      const result = await selection(session, controller.signal, {
        id: enabled ? selectedId : current.id,
        enabled,
        grant: enabled && !current.voiceConsent,
      });
      if (!controller.signal.aborted) {
        setCurrent(result);
      }
    } catch (e) {
      if (controller.signal.aborted) return;
      // 응답 유실이나 타 탭의 동의 변경 후에는 서버의 현재 상태로 버튼을 복구한다.
      if (!(e instanceof ApiError && e.status === 401)) {
        const latest = await selection(session, controller.signal).catch(
          () => null,
        );
        if (controller.signal.aborted) return;
        if (latest) {
          setCurrent(latest);
        }
      }
      setError(
        e instanceof ApiError && e.status === 401
          ? "입장 정보가 만료됐어요. 다시 입장해 주세요."
          : "설정을 바꾸지 못했어요. 동의와 복제 준비 상태를 확인해 주세요.",
      );
    } finally {
      if (pending.current === controller) pending.current = null;
      setBusy(false);
    }
  }
  return (
    <div>
      <p className="h2">
        {!current || revoked
          ? error
            ? "방 목소리 확인 실패"
            : "방 목소리 확인 중"
          : current.enabled
            ? "이 방에서 복제 목소리 사용 중"
            : "기본 목소리 사용 중"}
      </p>
      {error && <p role="alert">{error}</p>}
      {!current && error && (
        <button
          type="button"
          className="btn"
          onClick={() => {
            setError("");
            setRetry((count) => count + 1);
          }}
        >
          방 설정 다시 확인
        </button>
      )}
      {current && !revoked && (current.enabled || selectedId) && (
        <button
          type="button"
          role="switch"
          aria-checked={current.enabled}
          className="btn"
          onClick={() => void toggle()}
          disabled={busy || (!current.enabled && !canEnable)}
        >
          {current.enabled
            ? "이 방에서 복제 끄기"
            : current.voiceConsent
              ? "이 방에서 복제 켜기"
              : "이 방에서 목소리 사용에 동의하고 복제 켜기"}
        </button>
      )}
    </div>
  );
}
