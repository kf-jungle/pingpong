import { useId, useState } from "react";
import { ChevronDown } from "lucide-react";
import { languages } from "./roomApi";
import { langSchema, type Lang } from "./roomSchemas";

function LanguageChoice({
  label,
  name,
  value,
  onChange,
}: {
  label: string;
  name: string;
  value: Lang;
  onChange: (lang: Lang) => void;
}) {
  return (
    <div className="pp-choice" role="radiogroup" aria-label={label}>
      {langSchema.options.map((lang) => (
        <label key={lang}>
          <input
            type="radio"
            name={name}
            value={lang}
            checked={value === lang}
            onChange={() => onChange(lang)}
            // 이미 고른 언어를 다시 눌러 내 언어를 따라가게 할 때는 change가 오지 않는다.
            onClick={() => onChange(lang)}
          />
          <span lang={lang}>{languages[lang]}</span>
        </label>
      ))}
    </div>
  );
}

export function RoomLanguages({
  speakLang,
  listenLang,
}: {
  speakLang: Lang;
  listenLang: Lang;
}) {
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
      <p>내 언어</p>
      <LanguageChoice
        label="내 언어"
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
        듣기 언어 <strong lang={listen}>{languages[listen]}</strong>
        <ChevronDown size={16} aria-hidden="true" />
      </button>
      {/* 접혀 있어도 고른 값은 입장 요청에 함께 보낸다. */}
      <div className="pp-listen" id={id} inert={!open}>
        <div>
          <LanguageChoice
            label="듣기 언어"
            name="listen_lang"
            value={listen}
            onChange={(lang) => setChosen(lang === speak ? null : lang)}
          />
        </div>
      </div>
    </div>
  );
}
