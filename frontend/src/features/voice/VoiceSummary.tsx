import { RoomVoice } from "./RoomVoice";
import { ClonePreview } from "./ClonePreview";
import { useSample, markReady } from "./sample";

export function VoiceSummary({
  autoId,
  onDelete,
  showRoomControls = true,
}: {
  autoId?: string;
  onDelete?: () => void;
  showRoomControls?: boolean;
} = {}) {
  const sample = useSample();
  return (
    <div className="set">
      <div className="grow">
        {showRoomControls && <RoomVoice />}
        <p className="mut sm">
          {sample
            ? "직접 녹음한 샘플은 방에 연결하지 않으면 1시간 뒤 삭제돼요. 통화 중에는 복제를 꺼도 샘플이 유지돼요."
            : "목소리를 등록하지 않아도 통역을 이용할 수 있어요."}
        </p>
        {sample && (
          <ClonePreview
            onReady={markReady}
            key={sample}
            id={sample}
            auto={sample === autoId}
          />
        )}
      </div>
      {sample ? (
        <button
          type="button"
          className="btn qui dg"
          data-pp="delvoice"
          onClick={onDelete}
        >
          샘플 삭제
        </button>
      ) : (
        <button type="button" className="btn" data-go="voice-enroll">
          목소리 등록
        </button>
      )}
    </div>
  );
}
