import { currentSample } from "./sample";

export function VoiceSummary() {
  const sample = currentSample();
  return (
    <div className="set">
      <div className="grow">
        <p className="h2">기본 목소리 사용 중</p>
        <p className="mut sm">
          {sample
            ? "이 탭에서 샘플을 올렸어요. 복제는 아직 연결되지 않았어요. 1시간 뒤 자동 삭제를 요청해요."
            : "목소리를 등록하지 않아도 통역을 이용할 수 있어요."}
        </p>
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
