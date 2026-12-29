import { useId, useState } from "react";
import { ChevronDown } from "lucide-react";
import { languages } from "./roomApi";
import { langSchema, type Lang } from "./roomSchemas";

export function RoomLanguages({
  speakLang,
  listenLang,
}: {
  speakLang: Lang;
  listenLang: Lang;
}) {
  const [speak, setSpeak] = useState(speakLang);
  const [separate, setSeparate] = useState(speakLang !== listenLang);
  const [listen, setListen] = useState(listenLang);
  const id = useId();
  const options = Object.entries(languages).map(([value, label]) => (
    <option value={value} key={value}>
      {label}
    </option>
  ));
  return (
    <div className="pp-languages">
      <label>
        내 언어
        <select
          name="speak_lang"
          value={speak}
          onChange={(e) => setSpeak(langSchema.parse(e.target.value))}
        >
          {options}
        </select>
      </label>
      <button
        type="button"
        aria-expanded={separate}
        aria-controls={id}
        onClick={() => {
          if (!separate) setListen(speak);
          setSeparate(!separate);
        }}
      >
        듣기 언어 따로 설정 <ChevronDown size={15} aria-hidden="true" />
      </button>
      <div id={id} hidden={!separate}>
        {separate && (
          <label>
            듣기 언어
            <select
              name="listen_lang"
              value={listen}
              onChange={(e) => setListen(langSchema.parse(e.target.value))}
            >
              {options}
            </select>
          </label>
        )}
      </div>
      {!separate && <input type="hidden" name="listen_lang" value={speak} />}
    </div>
  );
}
