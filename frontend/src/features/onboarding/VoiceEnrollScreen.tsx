import { lazy, useEffect, useEffectEvent, useRef, useState } from "react";
import { Mic, Square, X } from "lucide-react";
import { ApiError } from "../../shared/api/client";
import { SpeakerTest } from "../voice/SpeakerTest";
import { RoomVoice } from "../voice/RoomVoice";
import { VoiceSummary } from "../voice/VoiceSummary";
import { useSample, saveSample } from "../voice/sample";
import { encodeWav } from "../voice/recording";
import {
  useRecording,
  fullTakeSeconds,
  singleLineSeconds,
} from "../voice/useRecording";
import { Preview } from "../voice/Preview";
import { Recognition } from "../voice/Recognition";
import { uploadSample, deleteSample } from "../voice/voiceApi";
import "./voiceEnroll.css";

const OnboardingGtL = import.meta.env.DEV
  ? lazy(async () => ({
      default: (await import("../../shared/layouts/onboarding")).OnboardingGtL,
    }))
  : null;

const prompts = [
  "내가 먼저 들어갈게, 엄호해 줘.",
  "오른쪽 건물 뒤에서 만나자.",
  "준비되면 다 같이 출발하자.",
];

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
  onContinue,
  onDelete,
}: {
  notice?: string;
  inRoom?: boolean;
  onContinue?: () => void;
  onDelete?: () => void;
}) {
  const mic = useRecording(prompts.length);
  const [consent, setConsent] = useState(false);
  const uploaded = useSample();
  const [review, setReview] = useState<{ id: string; clips: Float32Array[] }>();
  const [autoId, setAutoId] = useState<string>();
  const [testingSpeaker, setTestingSpeaker] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const transfer = useRef<AbortController | null>(null);
  useEffect(() => () => transfer.current?.abort(), []);
  const reviewing = useRef<string | undefined>(undefined);
  useEffect(
    () =>
      useSample.subscribe((id) => {
        if (reviewing.current && id !== reviewing.current) {
          reviewing.current = undefined;
          setReview(undefined);
          setConsent(false);
          mic.reset();
        }
      }),
    [mic],
  );
  const busy = mic.index !== null || saving || testingSpeaker;
  const clips = mic.clips.filter((clip) => clip !== null);
  const editing = clips.length > 0 && mic.index !== -1;
  const active = mic.index !== null;
  const limit = editing ? singleLineSeconds : fullTakeSeconds;
  const seconds = mic.recording
    ? Math.min(limit, Math.floor(mic.elapsedMs / 1000))
    : 0;
  async function submit() {
    if (!consent || busy || clips.length !== prompts.length || transfer.current)
      return;
    const controller = new AbortController();
    transfer.current = controller;
    mic.clearError();
    setSaving(true);
    setError("");
    try {
      let expiry: number | undefined;
      const id = await uploadSample(
        encodeWav(clips),
        controller.signal,
        (value) => {
          expiry = value;
        },
      );
      if (controller.signal.aborted || useSample.getState()) {
        await deleteSample(id);
        return;
      }
      reviewing.current = id;
      setReview({ id, clips });
      saveSample(id, expiry);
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
    <div className="gt gt-c wide stp voice-enrollment">
      {import.meta.env.DEV && OnboardingGtL ? (
        <OnboardingGtL />
      ) : (
        <section className="gt-l t-b">
          <p className="brand">
            <img className="pp-lockup" src="/wordmark.svg" alt="PingPong" />
          </p>
        </section>
      )}
      <section className="gt-r t-m">
        <div className="gt-in">
          <header>
            <h1>내 목소리 등록</h1>
            <p className="mut">
              {inRoom && uploaded
                ? "이 방에서 복제를 켜면 다른 언어로 듣는 참여자에게 내 목소리로 통역돼요."
                : uploaded
                  ? "내 목소리로 합성한 통역 예시를 들어 보세요."
                  : "한 번 녹음하고 내 목소리로 통역한 예시를 들어 보세요."}
            </p>
          </header>
          {uploaded && review?.id === uploaded ? (
            <Recognition
              id={uploaded}
              clips={review.clips}
              prompts={prompts}
              confirm={() => {
                setAutoId(uploaded);
                reviewing.current = undefined;
                setReview(undefined);
                setConsent(false);
                mic.reset();
              }}
              redo={(i) => {
                mic.remove(i);
                reviewing.current = undefined;
                setReview(undefined);
                setError("");
              }}
            />
          ) : uploaded ? (
            <VoiceSummary
              autoId={autoId}
              onDelete={onDelete}
              showRoomControls={!inRoom}
            />
          ) : (
            <>
              {notice && <p role="status">{notice}</p>}
              <label className="row voice-consent">
                <input
                  type="checkbox"
                  checked={consent}
                  aria-describedby="voice-retention"
                  disabled={saving}
                  onChange={(e) => {
                    setConsent(e.target.checked);
                    if (!e.target.checked) {
                      mic.reset();
                      setError("");
                    }
                  }}
                />
                <span>목소리 복제용 녹음과 임시 보관에 동의해요. (선택)</span>
              </label>
              <p className="mut sm voice-retention" id="voice-retention">
                업로드하면 AI가 세 문장을 인식해요. 직접 확인한 뒤 복제음을 만들
                수 있어요. 방에 연결하지 않으면 1시간 뒤, 게스트로 연결하면
                마지막 방이 끝날 때 삭제돼요. 이 탭의 내 목소리 설정에서 직접
                삭제할 수도 있어요.
              </p>
              <div className="voice-studio">
                <p className="voice-guide">
                  {editing
                    ? "녹음한 문장을 들어 보고 필요한 부분만 다시 녹음하세요."
                    : "세 문장을 이어 읽고, 문장 사이에 0.5초씩 쉬어 주세요."}
                </p>
                <p className="mut sm">편한 언어로 바꿔 읽어도 돼요.</p>
                <ol className={editing ? "voice-lines" : "voice-script"}>
                  {prompts.map((prompt, i) => {
                    const clip = mic.clips[i];
                    return (
                      <li
                        key={prompt}
                        aria-current={mic.index === i ? "step" : undefined}
                      >
                        <span className="voice-number">{i + 1}</span>
                        <div className="grow">
                          <p>{prompt}</p>
                          {clip && !active && <Preview clip={clip} index={i} />}
                        </div>
                        {editing && !active && (
                          <div className="voice-actions">
                            <button
                              type="button"
                              className="btn"
                              disabled={!consent || busy}
                              onClick={() => {
                                setError("");
                                void mic.start(i);
                              }}
                            >
                              {clip ? "다시 녹음" : "녹음 시작"}
                            </button>
                            {clip && (
                              <button
                                type="button"
                                className="btn qui"
                                disabled={busy}
                                onClick={() => {
                                  setError("");
                                  mic.clearError();
                                  mic.remove(i);
                                }}
                              >
                                삭제
                              </button>
                            )}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ol>
                {editing && !active && (
                  <button
                    type="button"
                    className="btn qui"
                    disabled={busy}
                    onClick={() => {
                      setError("");
                      void mic.startAll();
                    }}
                  >
                    전체 다시 녹음
                  </button>
                )}
                {(!editing || active) && (
                  <div className="voice-controls">
                    <div className="voice-monitor">
                      {mic.recording ? (
                        <Waveform level={mic.level} />
                      ) : (
                        <span className="voice-baseline" aria-hidden="true" />
                      )}
                      <span role="timer">
                        00:{String(seconds).padStart(2, "0")} / 00:{limit}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="btn pri voice-record"
                      data-recording={mic.recording}
                      disabled={!active && (!consent || busy)}
                      onClick={
                        active
                          ? mic.recording
                            ? mic.stop
                            : mic.cancel
                          : () => {
                              setError("");
                              void mic.startAll();
                            }
                      }
                    >
                      {mic.recording ? (
                        <Square
                          aria-hidden="true"
                          fill="currentColor"
                          size={16}
                        />
                      ) : active ? (
                        <X aria-hidden="true" size={20} />
                      ) : (
                        <Mic aria-hidden="true" size={20} />
                      )}
                      {active
                        ? mic.recording
                          ? "녹음 종료"
                          : "준비 취소"
                        : "녹음 시작"}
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
                      ? `${editing ? (mic.index ?? 0) + 1 + "번 " : ""}녹음 중 · 다 읽으면 종료하세요. 최대 ${limit}초까지 녹음돼요.`
                      : active
                        ? "마이크와 녹음을 확인하고 있어요."
                        : !consent
                          ? "동의하면 녹음을 시작할 수 있어요."
                          : editing
                            ? `녹음 ${clips.length} / ${prompts.length} · 화면을 벗어나면 올리지 않은 녹음은 사라져요.`
                            : "녹음 후 직접 확인하고 업로드할 수 있어요.")}
                  {mic.error && clips.length > 0 && " 이전 녹음이 유지돼요."}
                </p>
              </div>
            </>
          )}
          {inRoom && uploaded && review?.id !== uploaded ? (
            <RoomVoice onReturn={onContinue} />
          ) : (
            <div className="gt-f">
              {!uploaded && (
                <SpeakerTest
                  disabled={mic.index !== null || saving}
                  onPlaying={setTestingSpeaker}
                />
              )}
              <button
                className="btn qui"
                type="button"
                data-go="home"
                onClick={onContinue}
                disabled={saving}
              >
                {inRoom
                  ? "방으로 돌아가기"
                  : uploaded
                    ? "계속"
                    : "기본 목소리로 계속"}
              </button>
              {!uploaded && editing && (
                <button
                  className="btn pri"
                  type="button"
                  disabled={!consent || busy || clips.length !== prompts.length}
                  onClick={submit}
                >
                  {saving ? "업로드 중…" : "샘플 업로드"}
                </button>
              )}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
