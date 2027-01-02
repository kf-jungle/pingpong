import { enrollmentSeconds } from "./speechSelection";
import { useState, useEffect, useRef } from "react";
import type { z } from "zod";
import { useRoomCall } from "../room/roomCall";
import {
  useEnrollment,
  startEnrollment,
  stopEnrollment,
} from "./roomEnrollment";
import type { RoomSession } from "../room/roomApi";
import { useRoomConsentEntry } from "../room/session";
import { refreshRoomSession, useRoomSession } from "../room/roomSession";
import { ApiError } from "../../shared/api/client";
import { selection, type status } from "./roomVoiceApi";
import {
  useAutoVoice,
  changeAutoVoice,
  useReadySample,
  useSample,
  useVoiceOwner,
} from "./sample";

export function VoicePreference() {
  const owner = useVoiceOwner();
  const enabled = useAutoVoice();
  const [saving, setSaving] = useState<boolean | null>(null);
  const [error, setError] = useState(false);
  if (!owner || enabled === null) return null;
  return (
    <div className="voice-preference">
      <label>
        <input
          type="checkbox"
          checked={saving ?? enabled}
          disabled={saving !== null}
          onChange={async (event) => {
            setSaving(event.currentTarget.checked);
            setError(false);
            try {
              await changeAutoVoice(owner, event.currentTarget.checked);
              useEnrollment.setState((s) => ({ revision: s.revision + 1 }));
            } catch {
              setError(true);
            } finally {
              setSaving(null);
            }
          }}
        />
        다음 통화부터 내 목소리로 통역하기
      </label>
      <small>
        등록한 목소리가 없으면 통화 중 내 말소리 3초를 녹음해요. 원본은 삭제하고
        목소리 특징만 계정에 저장해요. 꺼도 저장한 목소리는 남아요.
      </small>
      {error && (
        <p role="alert">
          설정을 저장하지 못했어요. AI 통역 동의와 연결을 확인해 주세요.
        </p>
      )}
    </div>
  );
}

export function RoomVoice({ onReturn }: { onReturn?: () => void }) {
  const sample = useSample();
  const ready = useReadySample();
  const entry = useRoomConsentEntry("room");
  if (!entry?.session)
    return onReturn ? (
      <button type="button" className="btn" onClick={onReturn}>
        방으로 돌아가기
      </button>
    ) : (
      <p className="h2">기본 목소리 사용 중</p>
    );
  return (
    <RoomControls
      session={entry.session}
      onReturn={onReturn}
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
  onReturn,
}: {
  session: RoomSession;
  consented: boolean;
  ready: boolean;
  onReturn?: () => void;
}) {
  const sample = useSample();
  const owner = useVoiceOwner();
  const { phase, seconds, issue, revision } = useEnrollment();
  const mic = useRoomCall(
    (s) => s.call?.connection === "connected" && s.call.micOn,
  );
  const active = phase !== "idle";
  const clone = useRoomSession((s) =>
    s.roomId === session.roomId && s.myParticipantId === session.participantId
      ? s.voiceCloneStatus
      : null,
  );
  const pending = useRef<AbortController | null>(null);
  const [loaded, setLoaded] = useState<{
    room: RoomSession;
    revision: number;
    value: z.infer<typeof status>;
  }>();
  // 등록이나 철회 직후에는 새 상태가 오기 전에 이전 버튼이 다시 보이지 않게 한다.
  const current =
    loaded?.room === session && loaded.revision === revision
      ? loaded.value
      : undefined;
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
          setLoaded({ room: session, revision, value: s });
          if (s.enabled && !s.automatic) useEnrollment.setState({ issue: "" });
        }
      })
      .catch((e) => {
        if (controller.signal.aborted) return;
        setLoaded(undefined);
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
  }, [session, sample, revoked, retry, revision]);

  const cloneState =
    clone && clone.voiceSampleId === current?.id ? clone.state : current?.state;
  const selectedId =
    sample ??
    (cloneState === "ready" && current?.voiceConsent ? current.id : null);
  const canEnable =
    current?.aiConsent &&
    (ready || (cloneState === "ready" && current.id === selectedId));

  const applying = !!onReturn && !current?.enabled;

  const enableLabel = applying
    ? current?.voiceConsent
      ? "복제 켜고 방으로 돌아가기"
      : "목소리 사용에 동의하고 복제 켜기"
    : current?.voiceConsent
      ? "이 방에서 복제 켜기"
      : "이 방에서 목소리 사용에 동의하고 복제 켜기";

  async function toggle(cancelPending = false) {
    if (!current || busy || revoked) return;
    pending.current?.abort();
    setBusy(true);
    setError("");
    const enabled = !cancelPending && !current.enabled;
    const controller = new AbortController();
    pending.current = controller;
    function accept(result: z.infer<typeof status>) {
      setLoaded({ room: session, revision, value: result });
      if (enabled !== result.enabled) return false;
      if (
        enabled &&
        (result.id !== selectedId ||
          result.state !== "ready" ||
          !result.voiceConsent ||
          !result.aiConsent)
      )
        return false;
      void refreshRoomSession();
      if (enabled) {
        useEnrollment.setState({ issue: "" });
        onReturn?.();
      }
      return true;
    }
    try {
      const result = await selection(session, controller.signal, {
        id: enabled ? selectedId : current.id,
        enabled,
        grant: enabled && !current.voiceConsent,
      });
      if (!controller.signal.aborted && !accept(result)) {
        setError("목소리 설정이 반영되지 않았어요. 다시 시도해 주세요.");
      }
    } catch (e) {
      if (controller.signal.aborted) return;
      // 응답 유실이나 타 탭의 동의 변경 후에는 서버의 현재 상태로 버튼을 복구한다.
      if (!(e instanceof ApiError && e.status === 401)) {
        const latest = await selection(session, controller.signal).catch(
          () => null,
        );
        if (controller.signal.aborted) return;
        if (latest && accept(latest)) return;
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
  const waiting = !onReturn && !active && current?.pending && !issue;
  const offer =
    !waiting &&
    !onReturn &&
    !active &&
    current?.aiConsent &&
    !current.id &&
    !sample;
  const operating = active || current?.automatic;
  const heading = {
    idle:
      current?.automatic && !current.enabled
        ? "자동 등록이 끝나지 않았어요"
        : "",
    starting: "자동 등록을 시작하고 있어요",
    collecting: mic
      ? "내 목소리를 모으고 있어요"
      : "마이크를 켜면 등록을 이어가요",
    preparing: "통역에 쓸 목소리를 준비하고 있어요",
    stopping: "자동 등록을 취소하고 있어요",
  }[phase];
  return (
    <div className={onReturn ? "voice-room-controls" : "room-voice-controls"}>
      <p className="h2" role="status">
        {heading ||
          (!current || revoked
            ? error
              ? "방 목소리 확인 실패"
              : "방 목소리 확인 중"
            : current.enabled
              ? "이 방에서 복제 목소리 사용 중"
              : "기본 목소리 사용 중")}
      </p>
      {issue && <p role="alert">{issue}</p>}
      {waiting && (
        <>
          <small>
            {sample
              ? "마이크를 켜면 저장한 목소리를 사용해요."
              : "마이크를 켜면 내 말소리 3초를 모아 자동으로 등록해요."}
          </small>
          <button
            type="button"
            disabled={busy}
            onClick={() => void toggle(true)}
          >
            이번 방은 기본 목소리로 통역하기
          </button>
        </>
      )}
      {offer && (
        <>
          <small id="auto-voice-notice">
            {!mic && "마이크를 켜면 시작할 수 있어요. "}
            {owner
              ? "최대 1분 동안 내 말소리 3초를 모아 통역에 쓸 목소리 특징만 계정에 저장하고 원본은 삭제해요. 방을 나가도 유지되며 설정에서 삭제할 수 있어요."
              : "평소처럼 말씀해 주세요. 최대 1분 동안 말소리 3초를 모아 이 방에서만 목소리를 복제해요. 복제를 끄거나 방을 나가면 녹음과 목소리 특징을 삭제해요."}
          </small>
          <button
            type="button"
            className="cr-primary"
            disabled={!mic || busy}
            aria-describedby="auto-voice-notice"
            onClick={() => void startEnrollment(session, owner)}
          >
            {owner ? "동의하고 계정에 자동 등록" : "동의하고 자동 등록"}
          </button>
        </>
      )}
      {operating && (
        <>
          {phase === "collecting" && (
            <div className="cr-voice-progress">
              <progress
                aria-label="모은 목소리"
                aria-valuetext={`${seconds.toFixed(1)}초 / ${enrollmentSeconds}초`}
                max={enrollmentSeconds}
                value={seconds}
              />
              <small aria-hidden="true">
                {seconds.toFixed(1)} / {enrollmentSeconds}초
              </small>
            </div>
          )}
          <small>
            {active
              ? "준비될 때까지 기본 목소리로 통역해요. 이 창은 닫아도 돼요."
              : current?.enabled
                ? "이 방에서만 사용해요. 끄거나 방을 나가면 녹음과 목소리 특징을 삭제해요."
                : "이 기기에서 모은 음성은 이어서 쓸 수 없어요. 취소한 뒤 다시 시작해 주세요."}
          </small>
          <button
            type="button"
            className="btn"
            disabled={phase === "stopping"}
            onClick={() => void stopEnrollment(session, current?.id)}
          >
            {current?.enabled && !active
              ? "복제 끄고 임시 목소리 삭제"
              : "자동 등록 취소"}
          </button>
        </>
      )}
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
      {onReturn && (
        <button
          type="button"
          className="btn qui"
          onClick={onReturn}
          disabled={busy}
        >
          {current && !current.enabled
            ? "기본 목소리로 돌아가기"
            : "방으로 돌아가기"}
        </button>
      )}
      {current &&
        !waiting &&
        !operating &&
        !revoked &&
        (current.enabled || selectedId) && (
          <button
            type="button"
            role={applying ? undefined : "switch"}
            aria-checked={applying ? undefined : current.enabled}
            className={applying ? "btn pri" : "btn"}
            onClick={() => void toggle()}
            disabled={busy || (!current.enabled && !canEnable)}
          >
            {busy
              ? "설정 저장 중…"
              : current.enabled
                ? "이 방에서 복제 끄기"
                : enableLabel}
          </button>
        )}
    </div>
  );
}
