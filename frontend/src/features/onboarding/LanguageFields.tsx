import { update, useDemo } from "../../app/store";
import { languages, type Language } from "./consent";

export function LanguageFields() {
  const speakLang = useDemo((s) => s.speakLang);
  const listenLang = useDemo((s) => s.listenLang);
  return (
    <div className="pp-flex">
      {(["say", "hear"] as const).map((name) => (
        <label key={name}>
          {name === "say" ? "내가 말할 언어" : "통역을 들을 언어"}
          <select
            className="rev-input"
            name={name}
            value={name === "say" ? speakLang : listenLang}
            onChange={(e) => {
              const value = e.currentTarget.value;
              if (!Object.hasOwn(languages, value)) return;
              const language = value as Language;
              update(
                name === "say"
                  ? { speakLang: language }
                  : { listenLang: language },
              );
            }}
          >
            {Object.entries(languages).map(([code, label]) => (
              <option key={code} value={code}>
                {label}
              </option>
            ))}
          </select>
        </label>
      ))}
    </div>
  );
}
