import { useMicrophone } from "./useMicrophone";

export function MicrophoneTest({ retry = false }: { retry?: boolean }) {
  const { status, requesting, test, level } = useMicrophone();
  const message = {
    idle: "마이크를 허용하면 이 기기에서만 5초간 입력 크기를 확인해요.",
    granted:
      level === null
        ? "마이크 사용이 허용됐어요."
        : "말해 보세요. 반응이 없으면 음소거와 연결 상태를 확인해 주세요.",
    denied: retry ? null : "마이크 권한을 허용한 뒤 다시 시도해 주세요.",
    busy: "마이크를 사용 중인 다른 앱을 종료한 뒤 다시 시도해 주세요.",
    unavailable: "마이크를 찾거나 열 수 없어요. 장치 연결을 확인해 주세요.",
    unsupported:
      "현재 환경에서는 마이크를 사용할 수 없어요. 다른 기기나 브라우저에서 다시 시도해 주세요.",
  }[status];
  return (
    <div className="col">
      <p role="status" className="sm mut">
        {requesting ? "마이크 사용을 허용해 주세요." : message}
      </p>
      {level !== null && (
        <progress
          className="entry-meter"
          aria-label="입력 크기"
          value={level}
          max={100}
        />
      )}
      <button
        className={retry ? "btn pri" : "btn"}
        type="button"
        disabled={requesting}
        onClick={test}
      >
        {retry || status !== "idle" ? "다시 테스트" : "마이크 테스트"}
      </button>
    </div>
  );
}
