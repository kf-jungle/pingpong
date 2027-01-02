import { useDisplay } from "../../shared/display/language";
import "./serverRules.css";

/** 들어가기 전에 규칙을 보여 주고 동의를 받는다. 초대 링크와 공개 서버 찾기가 함께 쓴다. */
export function RulesConsent({
  rules,
  agreed,
  disabled,
  onChange,
}: {
  rules: string;
  agreed: boolean;
  disabled: boolean;
  /** 없으면 규칙만 보여 준다. */
  onChange: ((agreed: boolean) => void) | undefined;
}) {
  const { t } = useDisplay();
  return (
    <section className="server-rules" aria-label={t("서버 규칙")}>
      <b>{t("서버 규칙")}</b>
      {/* 긴 규칙을 키보드로도 내려 읽을 수 있게 한다. */}
      <p className="server-rules-text" tabIndex={0}>
        {rules}
      </p>
      {onChange && (
        <label>
          <input
            type="checkbox"
            checked={agreed}
            disabled={disabled}
            onChange={(event) => onChange(event.target.checked)}
          />
          {t("규칙을 읽었고 동의해요")}
        </label>
      )}
    </section>
  );
}
