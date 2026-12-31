import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Check, Mic, RotateCcw, Square, X } from "lucide-react";
import { ApiError } from "../../shared/api/client";
import { RoomVoice } from "../voice/RoomVoice";
import { VoiceSummary } from "../voice/VoiceSummary";
import { useSample, saveSample } from "../voice/sample";
import { encodeWav } from "../voice/recording";
import { useRecording, recordingSeconds } from "../voice/useRecording";
import { uploadSample, deleteSample } from "../voice/voiceApi";
import "./voiceEnroll.css";

function Waveform({ level }: { level: number }) {
  const [levels, setLevels] = useState<number[]>(() => Array(42).fill(0));
  const sample = useEffectEvent(() => {
    setLevels((previous) => [...previous.slice(1), level]);
  });
  useEffect(() => {
    const timer = window.setInterval(sample, 75);
    return () => window.clearInterval(timer);
  }, []);
  return (
    <div
      className="voice-wave"
      role="meter"
      aria-label="마이크 입력 레벨"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={level}
    >
      {levels.map((value, i) => (
        <span key={i} style={{ height: 3 + 30 * Math.sqrt(value / 100) }} />
      ))}
    </div>
  );
}

export function VoiceEnrollScreen({
  notice,
  inRoom = false,
  skipLabel = "기본 목소리로 계속",
  onContinue,
  onDelete,
}: {
  notice?: string;
  inRoom?: boolean;
  skipLabel?: string;
  onContinue?: () => void;
  onDelete?: () => void;
}) {
  const uploaded = useSample();
  const [autoId, setAutoId] = useState<string>();
  const [saving, setSaving] = useState(false);
  return (
    <div className="gt gt-c wide stp voice-enrollment">
      <section className="gt-l t-b">
        <p className="brand">
          <img className="pp-lockup" src="/wordmark.svg" alt="PingPong" />
        </p>
      </section>
      <section className="gt-r t-m">
        <div className="gt-in">
          <header>
            <h1>내 목소리 등록</h1>
            <p className="mut">
              {inRoom && uploaded
                ? "이 방에서 복제를 켜면 다른 언어로 듣는 참여자에게 내 목소리로 통역돼요."
                : uploaded
                  ? "내 목소리로 합성한 통역 예시를 들어 보세요."
                  : "한 문장만 녹음하면 내 목소리로 통역한 예시를 들을 수 있어요."}
            </p>
          </header>
          {uploaded ? (
            <VoiceSummary
              autoId={autoId}
              onDelete={onDelete}
              showRoomControls={!inRoom}
            />
          ) : (
            <>
              {notice && <p role="status">{notice}</p>}
              <VoiceRecorder
                saving={saving}
                setSaving={setSaving}
                onUploaded={(id, expiry) => {
                  setAutoId(id);
                  saveSample(id, expiry);
                }}
              />
            </>
          )}
          {inRoom && uploaded ? (
            <RoomVoice onReturn={onContinue} />
          ) : (
            <div className="gt-f">
              <button
                className="btn qui"
                type="button"
                data-go="home"
                onClick={onContinue}
                disabled={saving}
              >
                {inRoom ? "방으로 돌아가기" : uploaded ? "계속" : skipLabel}
              </button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

function VoiceRecorder({
  saving,
  setSaving,
  onUploaded,
}: {
  saving: boolean;
  setSaving: (saving: boolean) => void;
  onUploaded: (id: string, expiry?: number) => void;
}) {
  const mic = useRecording();
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState("");
  const transfer = useRef<AbortController | null>(null);
  useEffect(() => () => transfer.current?.abort(), []);
  const ready = mic.clip && !mic.busy;
  const seconds = mic.recording
    ? Math.min(recordingSeconds, Math.floor(mic.elapsedMs / 1000))
    : 0;

  function start() {
    setConsent(true);
    setError("");
    void mic.start();
  }

  function withdraw() {
    mic.reset();
    setConsent(false);
    setError("");
  }

  async function submit() {
    if (!consent || mic.busy || !mic.clip || transfer.current) return;
    const controller = new AbortController();
    transfer.current = controller;
    mic.clearError();
    setSaving(true);
    setError("");
    try {
      let expiry: number | undefined;
      const id = await uploadSample(
        encodeWav(mic.clip),
        controller.signal,
        (value) => {
          expiry = value;
        },
      );
      if (controller.signal.aborted || useSample.getState()) {
        await deleteSample(id);
        return;
      }
      onUploaded(id, expiry);
    } catch (e) {
      if (!controller.signal.aborted)
        setError(
          e instanceof ApiError && e.code === "VOICE_CLONE_UNAVAILABLE"
            ? "지금은 샘플을 저장할 수 없어요. 기본 목소리로 계속할 수 있어요."
            : e instanceof ApiError && e.code === "TOO_MANY_REQUESTS"
              ? "업로드 요청이 많아요. 5분 뒤 다시 시도해 주세요."
              : "업로드를 확인하지 못했어요. 연결 상태를 확인하고 다시 시도해 주세요.",
        );
    } finally {
      transfer.current = null;
      setSaving(false);
    }
  }

  return (
    <>
      <div className="voice-studio">
        <p className="voice-script">
          오른쪽 건물 뒤에서 잠깐 기다렸다가 우리 팀이 모두 모이면 다 같이
          출발하자.
        </p>
        {ready ? (
          <div className="voice-controls">
            <button
              className="btn"
              type="button"
              disabled={saving}
              onClick={start}
            >
              <RotateCcw aria-hidden="true" size={16} />
              다시 녹음
            </button>
            <button
              className="btn pri voice-record"
              type="button"
              disabled={saving}
              onClick={submit}
            >
              <Check aria-hidden="true" size={18} />
              {saving ? "업로드 중…" : "업로드하고 복제음 만들기"}
            </button>
          </div>
        ) : (
          <div className="voice-controls">
            <div className="voice-monitor">
              {mic.recording ? (
                <Waveform level={mic.level} />
              ) : (
                <span className="voice-baseline" aria-hidden="true" />
              )}
              <span role="timer">
                00:{String(seconds).padStart(2, "0")} / 00:{recordingSeconds}
              </span>
            </div>
            <button
              type="button"
              className="btn pri voice-record"
              data-recording={mic.recording}
              aria-describedby={consent ? undefined : "voice-retention"}
              onClick={mic.recording ? mic.stop : mic.busy ? mic.cancel : start}
            >
              {mic.recording ? (
                <Square aria-hidden="true" fill="currentColor" size={16} />
              ) : mic.busy ? (
                <X aria-hidden="true" size={20} />
              ) : (
                <Mic aria-hidden="true" size={20} />
              )}
              {mic.recording
                ? "녹음 종료"
                : mic.busy
                  ? "준비 취소"
                  : consent
                    ? "녹음 시작"
                    : "동의하고 녹음 시작"}
            </button>
          </div>
        )}
        <p
          role="status"
          className={mic.error || error ? "voice-error" : "mut sm"}
        >
          {error ||
            mic.error ||
            (mic.recording
              ? "다 읽으면 녹음을 종료해 주세요."
              : mic.busy
                ? "마이크와 녹음을 확인하고 있어요."
                : saving
                  ? "녹음을 업로드하고 있어요."
                  : ready
                    ? "녹음이 끝났어요. 아직 업로드하지 않았어요."
                    : "평소 목소리로 5~8초 정도 자연스럽게 읽어 주세요.")}
          {mic.error && mic.clip && " 이전 녹음이 유지돼요."}
        </p>
      </div>
      <div className="voice-retention">
        <p className="mut sm" id="voice-retention">
          목소리 복제를 위한 녹음과 임시 보관은 선택 사항이에요. 언제든 삭제할
          수 있어요. 방에 연결하지 않으면 1시간 뒤, 연결하면 마지막 방이 빌 때
          삭제돼요. 회원은 최소 1시간 보관돼요.
        </p>
        {consent && (
          <button
            type="button"
            className="btn qui"
            disabled={saving}
            onClick={withdraw}
          >
            동의 철회
          </button>
        )}
      </div>
    </>
  );
}
