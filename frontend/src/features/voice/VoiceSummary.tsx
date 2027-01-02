import { useDisplay } from "../../shared/display/language";
import { Check, Mic, Trash2 } from "lucide-react";
import { useRoomConsentEntry } from "../room/session";
import { RoomVoice, VoicePreference } from "./RoomVoice";
import { ClonePreview } from "./ClonePreview";
import { useSample, useReadySample, markReady, useVoiceOwner } from "./sample";
import "./voiceSummary.css";

export function VoiceSummary({
  autoId,
  onDelete,
  enrollment = false,
}: {
  autoId?: string;
  onDelete?: () => void;
  enrollment?: boolean;
} = {}) {
  const { t } = useDisplay();
  const owner = useVoiceOwner();
  const sample = useSample();
  const ready = useReadySample();
  const room = useRoomConsentEntry("room");
  const complete = sample && ready === sample;
  const Title = enrollment ? "h1" : "h2";
  return (
    <div className="voice-summary">
      <div className="voice-intro">
        <span className="voice-symbol" aria-hidden="true">
          {complete ? <Check strokeWidth={2.5} /> : <Mic />}
        </span>
        <div>
          <Title aria-live="polite">
            {complete
              ? t("목소리 등록 완료")
              : sample
                ? t("내 목소리 등록")
                : t("내 목소리로 통역하기")}
          </Title>
          <p>
            {complete
              ? room?.session
                ? t("내 목소리로 통역한 예시를 들어 보세요.")
                : t("통화방에서 쓸 내 목소리를 미리 들어 보세요.")
              : sample
                ? t("등록이 끝나면 통역 예시를 들어 볼 수 있어요.")
                : t("5초 정도 편하게 말하면 내 목소리로 통역할 수 있어요.")}
          </p>
        </div>
        {!sample && (
          <button type="button" className="btn pri" data-go="voice-enroll">
            {t("목소리 등록")}
          </button>
        )}
      </div>
      {sample && (
        <>
          <ClonePreview
            onReady={markReady}
            key={sample}
            id={sample}
            auto={sample === autoId}
          />
          <div className="voice-sample-info">
            <p>
              {owner
                ? complete
                  ? t(
                      "원본 녹음은 삭제했어요. 목소리 특징은 삭제하거나 동의를 철회할 때까지 계정에 남아요.",
                    )
                  : t(
                      "등록이 끝나면 원본을 삭제하고 목소리 특징만 계정에 저장해요.",
                    )
                : t(
                    "이 녹음은 통화에 쓰지 않으면 1시간 뒤에 삭제돼요. 통화에 쓰면 모두가 방을 나갈 때까지 보관해요.",
                  )}
            </p>
            <button
              type="button"
              className="btn qui dg"
              data-pp="delvoice"
              onClick={onDelete}
            >
              <Trash2 aria-hidden="true" size={16} />
              {owner ? t("목소리 삭제") : t("샘플 삭제")}
            </button>
          </div>
        </>
      )}
      {!enrollment && <VoicePreference />}
      {!enrollment && room?.session && <RoomVoice />}
    </div>
  );
}
