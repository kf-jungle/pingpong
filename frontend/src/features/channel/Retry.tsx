import { useDisplay } from "../../shared/display/language";
export function Retry({ text, retry }: { text: string; retry: () => void }) {
  const { t } = useDisplay();
  return (
    <p role="alert">
      {t(text)}
      <button type="button" onClick={retry}>
        {t("다시 시도")}
      </button>
    </p>
  );
}
