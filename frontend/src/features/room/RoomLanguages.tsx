import { useDisplay } from "../../shared/display/language";
import { useId, useState } from "react";
import { ChevronDown } from "lucide-react";
import { LanguageChoice } from "./formFields";
import { languages } from "./roomApi";
import type { Lang } from "./roomSchemas";

export function RoomLanguages({
  speakLang,
  listenLang,
}: {
  speakLang: Lang;
  listenLang: Lang;
}) {
  const { t } = useDisplay();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [speak, setSpeak] = useState(speakLang);
  // 따로 고르기 전까지는 비워 두고 내 언어를 따라간다.
  const [chosen, setChosen] = useState(
    listenLang === speakLang ? null : listenLang,
  );
  const listen = chosen ?? speak;
  return (
    <div className="pp-languages">
      <p>{t("내 언어")}</p>
      <LanguageChoice
        label={t("내 언어")}
        name="speak_lang"
        value={speak}
        onChange={setSpeak}
      />
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
      >
        {t("듣기 언어")} <strong lang={listen}>{t(languages[listen])}</strong>
        <ChevronDown size={16} aria-hidden="true" />
      </button>
      {/* 접혀 있어도 고른 값은 입장 요청에 함께 보낸다. */}
      <div className="pp-listen" id={id} inert={!open}>
        <div>
          <LanguageChoice
            label={t("듣기 언어")}
            name="listen_lang"
            value={listen}
            onChange={(lang) => setChosen(lang === speak ? null : lang)}
          />
        </div>
      </div>
    </div>
  );
}
