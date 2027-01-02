import { useDisplay } from "../../shared/display/language";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import {
  MessageCircle,
  Mic,
  RefreshCw,
  RotateCcw,
  Upload,
  Square,
  X,
} from "lucide-react";
import { ApiError } from "../../shared/api/client";
import { RoomVoice, VoicePreference } from "../voice/RoomVoice";
import { VoiceSummary } from "../voice/VoiceSummary";
import {
  useSample,
  useReadySample,
  saveSample,
  useVoiceOwner,
} from "../voice/sample";
import { targetSpeechMs } from "../voice/speechTimer";
import { encodeWav } from "../voice/recording";
import { useRecording, recordingSeconds } from "../voice/useRecording";
import { uploadSample, deleteSample } from "../voice/voiceApi";
import "./voiceEnroll.css";

const examples = [
  "제 목소리 잘 들리세요? 저는 이제 준비됐어요.",
  "다들 오늘 어땠어요? 저는 이제 막 집에 왔어요.",
  "오랜만이에요. 요즘 무슨 게임 하세요?",
  "잠깐만요. 물 한 잔만 가져올게요.",
  "다들 어디로 갈까요? 저는 왼쪽으로 갈게요.",
];

function VoiceHeading({ description }: { description: string }) {
  const { t } = useDisplay();
  return (
    <header>
      <h1>{t("내 목소리 등록")}</h1>
      <p className="mut">{t(description)}</p>
    </header>
  );
}

function Waveform({ level }: { level: number }) {
  const { t } = useDisplay();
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
      aria-label={t("마이크 입력 레벨")}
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
  const { t: tr } = useDisplay();
  const uploaded = useSample();
  const owner = useVoiceOwner();
  const ready = useReadySample();
  const [autoId, setAutoId] = useState<string>();
  const [saving, setSaving] = useState(false);
  return (
    <div
      className="gt gt-c wide stp voice-enrollment"
      data-uploaded={!!uploaded}
    >
      <section className="gt-l t-b">
        <p className="brand">
          <img className="pp-lockup" src="/wordmark.svg" alt="PingPong" />
        </p>
      </section>
      <section className="gt-r t-m">
        <div className="gt-in">
          {uploaded ? (
            <VoiceSummary enrollment autoId={autoId} onDelete={onDelete} />
          ) : (
            <VoiceRecorder
              key={owner ? "member:" + owner : "guest"}
              notice={notice}
              saving={saving}
              setSaving={setSaving}
              onUploaded={(id, expiry) => {
                setAutoId(id);
                saveSample(id, expiry);
              }}
            />
          )}
          {!inRoom && !saving && <VoicePreference />}
          {inRoom && uploaded ? (
            <RoomVoice onReturn={onContinue} />
          ) : (
            <div className="gt-f">
              <button
                className={
                  uploaded && uploaded === ready
                    ? "btn pri voice-record"
                    : "btn qui"
                }
                type="button"
                data-go={uploaded ? "set-myvoice" : "home"}
                onClick={onContinue}
                disabled={saving}
              >
                {inRoom
                  ? tr("방으로 돌아가기")
                  : uploaded
                    ? uploaded === ready
                      ? tr("완료")
                      : tr("돌아가기")
                    : skipLabel}
              </button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

function VoiceRecorder({
  notice,
  saving,
  setSaving,
  onUploaded,
}: {
  notice?: string;
  saving: boolean;
  setSaving: (saving: boolean) => void;
  onUploaded: (id: string, expiry?: number) => void;
}) {
  const { t } = useDisplay();
  const owner = useVoiceOwner();
  const mic = useRecording();
  const [example, setExample] = useState(0);
  const [retryFile, setRetryFile] = useState<Blob | null>(null);
  const [error, setError] = useState("");
  const transfer = useRef<AbortController | null>(null);
  useEffect(() => () => transfer.current?.abort(), []);

  function hint() {
    if (saving) return "녹음을 업로드하고 있어요.";
    if (mic.recording) {
      if (!mic.meter) return "말을 마치면 ‘끝내고 등록’을 눌러 주세요.";
      if (mic.meter.paused && mic.meter.spokenMs < 1000)
        return "말소리가 들릴 때만 시간을 세요.";
      if (mic.meter.paused) return "더 말하거나 녹음을 끝내도 돼요.";
      return "말소리가 충분히 모이면 자동으로 끝나요.";
    }
    if (mic.busy) return "마이크와 녹음을 확인하고 있어요.";
    return "예시 대신 하고 싶은 말을 하셔도 돼요.";
  }

  async function start() {
    if (mic.busy || transfer.current) return;
    setRetryFile(null);
    setError("");
    const clip = await mic.start();
    if (clip) await submit(encodeWav(clip));
  }

  async function submit(file: Blob) {
    if (
      transfer.current ||
      useSample.getState() ||
      owner !== useVoiceOwner.getState()
    )
      return;
    const controller = new AbortController();
    transfer.current = controller;
    setSaving(true);
    setError("");
    try {
      let expiry: number | undefined;
      const id = await uploadSample(
        file,
        controller.signal,
        (value) => {
          expiry = value;
        },
        owner,
      );
      if (
        controller.signal.aborted ||
        useSample.getState() ||
        owner !== useVoiceOwner.getState()
      ) {
        await deleteSample(id);
        return;
      }
      onUploaded(id, expiry);
    } catch (e) {
      if (controller.signal.aborted) return;
      setRetryFile(file);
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

  const action = saving
    ? { label: t("등록 중…"), icon: Upload, onClick: undefined }
    : mic.recording
      ? { label: t("끝내고 등록"), icon: Square, onClick: mic.stop }
      : mic.busy
        ? { label: t("준비 취소"), icon: X, onClick: mic.cancel }
        : { label: t("동의하고 녹음 시작"), icon: Mic, onClick: start };

  return (
    <>
      <VoiceHeading
        description={t(
          "평소처럼 편하게 {0}초 정도 말해 주세요.",
          targetSpeechMs / 1000,
        )}
      />
      {notice && !mic.busy && !saving && !retryFile && (
        <p role="status">{t(notice)}</p>
      )}
      <div className="voice-studio">
        <div className="voice-example">
          <p className="voice-example-label">
            <MessageCircle aria-hidden="true" size={17} />{" "}
            {t("이렇게 말해 보세요")}
          </p>
          <p className="voice-script" aria-live="polite" aria-atomic="true">
            “{examples[example]}”
          </p>
          <button
            type="button"
            className="voice-suggest"
            disabled={saving || (mic.busy && !mic.recording)}
            onClick={() => setExample((i) => (i + 1) % examples.length)}
          >
            <RefreshCw aria-hidden="true" size={15} /> {t("다른 문장 보기")}
          </button>
        </div>
        <div className="voice-controls">
          {retryFile && !saving ? (
            <>
              <button
                className="btn"
                type="button"
                onClick={start}
                aria-describedby="voice-retention"
              >
                <RotateCcw aria-hidden="true" size={16} /> {t("다시 녹음")}
              </button>
              <button
                className="btn pri voice-record"
                type="button"
                onClick={() => submit(retryFile)}
                aria-describedby="voice-retention"
              >
                <Upload aria-hidden="true" size={18} /> {t("다시 전송")}
              </button>
            </>
          ) : (
            <>
              {mic.recording && (
                <div className="voice-monitor">
                  {mic.meter ? (
                    <>
                      <Waveform level={mic.meter.level} />
                      <span role="timer" aria-label={t("말한 시간")}>
                        {(Math.floor(mic.meter.spokenMs / 100) / 10).toFixed(1)}{" "}
                        / {targetSpeechMs / 1000}
                        {t("초")}
                      </span>
                    </>
                  ) : (
                    <span role="timer" aria-label={t("녹음 시간")}>
                      {Math.floor(mic.elapsedMs / 1000)} / {recordingSeconds}
                      {t("초")}
                    </span>
                  )}
                </div>
              )}
              <button
                type="button"
                className="btn pri voice-record"
                disabled={saving}
                data-recording={mic.recording}
                aria-describedby={!mic.busy ? "voice-retention" : undefined}
                onClick={action.onClick}
              >
                <action.icon
                  aria-hidden="true"
                  size={mic.recording ? 16 : 20}
                  fill={mic.recording ? "currentColor" : "none"}
                />
                {action.label}
              </button>
              {mic.recording && (
                <button type="button" className="btn qui" onClick={mic.cancel}>
                  {t("녹음 취소")}
                </button>
              )}
            </>
          )}
        </div>
        <p
          role="status"
          className={mic.error || error ? "voice-error" : "mut sm"}
        >
          {t(error) || t(mic.error) || t(hint())}
        </p>
      </div>
      <div className="voice-retention">
        <p className="mut sm" id="voice-retention">
          {owner
            ? t(
                "녹음이 끝나면 자동으로 전송해 통역 예시를 만들어요. 통역에 쓸 목소리 특징만 계정에 저장하고 원본 녹음은 삭제해요. 설정에서 언제든 삭제할 수 있어요.",
              )
            : t(
                "녹음이 끝나면 목소리 복제를 위해 자동으로 전송하고 임시 보관해요. 방에 연결하지 않으면 1시간 뒤, 연결하면 마지막 방이 빌 때 삭제돼요. 직접 삭제할 수도 있어요.",
              )}
        </p>
        {retryFile && !saving && (
          <button
            type="button"
            className="btn qui"
            onClick={() => {
              setRetryFile(null);
              setError("");
            }}
          >
            {t("녹음 삭제")}
          </button>
        )}
      </div>
    </>
  );
}
