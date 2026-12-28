import { lazy, useEffect, useRef, useState } from "react";
import { ApiError } from "../../shared/api/client";
import { SpeakerTest } from "../voice/SpeakerTest";
import { RoomVoice } from "../voice/RoomVoice";
import { VoiceSummary } from "../voice/VoiceSummary";
import { useSample, saveSample } from "../voice/sample";
import { encodeWav } from "../voice/recording";
import { useRecording } from "../voice/useRecording";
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
  async function submit() {
    if (!consent || busy || clips.length !== prompts.length || transfer.current)
      return;
    const controller = new AbortController();
    transfer.current = controller;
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
                : "세 문장을 녹음하고 올리면 내 목소리로 합성한 예시를 들어볼 수 있어요."}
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
              <SpeakerTest
                disabled={mic.index !== null || saving}
                onPlaying={setTestingSpeaker}
              />
              <label className="row">
                <input
                  type="checkbox"
                  checked={consent}
                  disabled={saving}
                  onChange={(e) => {
                    setConsent(e.target.checked);
                    if (!e.target.checked) {
                      mic.reset();
                      setError("");
                    }
                  }}
                />
                <span>
                  목소리 복제용 녹음과 임시 보관에 동의해요. (선택)
                  <br />
                  <span className="mut sm">
                    업로드하면 AI가 세 문장을 인식해요. 확인 후 복제음을 만들 수
                    있어요. 방에 연결하지 않으면 1시간 뒤, 게스트로 연결하면
                    마지막 방이 끝날 때 삭제돼요. 이 탭의 내 목소리 설정에서
                    직접 삭제할 수도 있어요.
                  </span>
                </span>
              </label>
              <p className="mut sm">
                아래 문장은 편한 언어로 바꿔 읽어도 돼요.
              </p>
              <ol className="voice-lines">
                {prompts.map((prompt, i) => {
                  const clip = mic.clips[i],
                    active = mic.index === i;
                  return (
                    <li key={prompt}>
                      <span className="mut">{i + 1}</span>
                      <div className="grow">
                        <p>{prompt}</p>
                        {clip && mic.index === null && (
                          <Preview clip={clip} index={i} />
                        )}
                      </div>
                      {active ? (
                        <button
                          type="button"
                          className="btn pri"
                          onClick={mic.recording ? mic.stop : mic.cancel}
                        >
                          {mic.recording ? "녹음 종료" : "준비 취소"}
                        </button>
                      ) : (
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
                      )}
                      {clip && (
                        <button
                          type="button"
                          className="btn qui"
                          disabled={busy}
                          onClick={() => mic.remove(i)}
                        >
                          삭제
                        </button>
                      )}
                    </li>
                  );
                })}
              </ol>
              {mic.recording && (
                <label className="row">
                  마이크 입력{" "}
                  <meter
                    aria-label="마이크 입력 레벨"
                    min={0}
                    max={100}
                    value={mic.level}
                  />{" "}
                  {mic.level === 0
                    ? "입력이 없으면 음소거를 확인해 주세요."
                    : mic.level + "%"}
                </label>
              )}
              <p role="status" className="mut sm">
                {mic.error ||
                  error ||
                  (mic.recording
                    ? "문장을 다 읽으면 녹음 종료를 눌러 주세요. 12초 후 자동으로 멈춰요."
                    : `녹음 ${clips.length} / 3 · 화면을 벗어나면 올리지 않은 녹음은 사라져요.`)}
              </p>
            </>
          )}
          {inRoom && uploaded && review?.id !== uploaded ? (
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
                {inRoom
                  ? "방으로 돌아가기"
                  : uploaded
                    ? "계속"
                    : "기본 목소리로 계속"}
              </button>
              {!uploaded && (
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
