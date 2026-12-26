import { ClonePreview } from "./ClonePreview";
import { useSample } from "./sample";

export function VoiceSummary({ autoId }: { autoId?: string } = {}) {
  const sample = useSample();
  return (
    <div className="set">
      <div className="grow">
        <p className="h2">기본 목소리 사용 중</p>
        <p className="mut sm">
          {sample
            ? "샘플은 1시간 뒤 자동 삭제돼요. 미리 듣기만으로 통화 목소리가 바뀌지는 않아요."
            : "목소리를 등록하지 않아도 통역을 이용할 수 있어요."}
        </p>
        {sample && (
          <ClonePreview key={sample} id={sample} auto={sample === autoId} />
        )}
      </div>
      {sample ? (
        <button type="button" className="btn qui dg" data-pp="delvoice">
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
