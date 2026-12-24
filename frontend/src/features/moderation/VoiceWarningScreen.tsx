import { Agent } from "../agent/Agent";
import { VoiceRoomLayout } from "../../shared/layouts";
export function VoiceWarningScreen() {
  return (
    <>
      <VoiceRoomLayout />
      <div
        className="pop t-r"
        style={{
          width: "520px",
          boxShadow: "0 0 0 2px var(--speak-text),var(--shadow)",
        }}
        role="alert"
      >
        <div
          className="row"
          style={{
            alignItems: "flex-start",
            rowGap: "16px",
            columnGap: "16px",
          }}
        >
          <span className="sp">
            <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
              <use href="/artwork.svg#gf285e2f79d" />
            </svg>
          </span>
          <div className="grow">
            <p className="h2">방금 한 말이 이 서버의 규칙에 어긋납니다</p>
            <p
              className="sm mut"
              style={{
                marginTop: "4px",
                marginRight: "0px",
                marginBottom: "12px",
                marginLeft: "0px",
              }}
            >
              Haruto를 향한 괴롭힘으로 감지했습니다. 관리자에게 시각과 유형이
              전달됐습니다.
            </p>
            <div className="row">
              <button className="btn pri" type="button">
                확인
              </button>
              <button className="btn qui" type="button" data-go="report">
                잘못 감지했어요
              </button>
            </div>
          </div>
        </div>
      </div>
      <Agent />
    </>
  );
}
