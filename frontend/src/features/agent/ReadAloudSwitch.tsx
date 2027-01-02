import { useDisplay } from "../../shared/display/language";
import { setReadAloud, useReadAloud } from "./readAloud";
import "./agentReply.css";

export function ReadAloudSwitch() {
  const { t } = useDisplay();
  const readAloud = useReadAloud((s) => s.readAloud);
  return (
    <label className="agent-read-aloud">
      <span>
        <b>{t("음성 명령 결과 듣기")}</b>
        <small id="agent-read-aloud-help">
          {t(
            "끄면 바뀐 결과를 화면에만 보여 줘요. 되묻는 질문과 실패는 늘 소리로 들려줘요.",
          )}
        </small>
      </span>
      <input
        type="checkbox"
        role="switch"
        aria-label={t("음성 명령 결과 듣기")}
        aria-describedby="agent-read-aloud-help"
        checked={readAloud}
        onChange={(e) => setReadAloud(e.target.checked)}
      />
    </label>
  );
}
