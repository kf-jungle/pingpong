import { useState, useEffect, useRef } from "react";
import { z } from "zod";
import { useDemo } from "../../app/store";
import { useRoomConsentEntry } from "../room/session";
import { useRoomSession } from "../room/roomSession";
import { ApiError } from "../../shared/api/client";
import { voiceFetch } from "./voiceApi";
import { useSample } from "./sample";
import { entrySchema, readOrChangeVoice, type Entry } from "./roomVoiceSession";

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
type Session = Entry["session"];

async function selection(
  session: Session,
  signal: AbortSignal,
  change?: { id: string | null; enabled: boolean; grant: boolean },
) {
  return readOrChangeVoice(session.roomToken, async () => {
    signal.throwIfAborted();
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
      signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
      cache: "no-store",
    });
    if (!response.ok) throw new ApiError("VOICE_SELECTION", response.status);
    const result = status.parse(await response.json());
    signal.throwIfAborted();
    return result;
  });
}

// PP-13 입장 세션이 없는 미리 보기 화면은 참여자 설정을 바꾸지 않는다.
export function RoomVoice({ ready }: { ready: boolean }) {
  const sample = useSample();
  const raw = useDemo((s) => ("roomEntry" in s ? s.roomEntry : null));
  const room = useRoomConsentEntry("room");
  const entry = entrySchema.safeParse(room ?? raw);
  if (!entry.success) return <p className="h2">기본 목소리 사용 중</p>;
  return (
    <RoomControls
      entry={entry.data}
      ready={ready}
      key={JSON.stringify([entry.data.session.roomToken, sample])}
    />
  );
}

function RoomControls({ entry, ready }: { entry: Entry; ready: boolean }) {
  const sample = useSample();
  const { roomId, roomToken } = entry.session;
  const clone = useRoomSession((s) =>
    s.roomId === roomId ? s.voiceCloneStatus : null,
  );
  const pending = useRef<AbortController | null>(null);
  const [current, setCurrent] = useState<z.infer<typeof status>>();
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [busy, setBusy] = useState(false);
  // 다른 탭에서 동의를 철회한 뒤에는 이전 방 설정을 사용하지 않는다.
  const revoked = Boolean(
    current?.voiceConsent && !entry.consent.voiceEnrollment,
  );

  useEffect(() => {
    const controller = new AbortController();

    pending.current = controller;
    selection({ roomId, roomToken }, controller.signal)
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
  }, [roomId, roomToken, sample, revoked, retry]);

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
      const result = await selection(entry.session, controller.signal, {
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
        const latest = await selection(entry.session, controller.signal).catch(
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
