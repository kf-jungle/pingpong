import { languages } from "../room/roomApi";
import { langSchema, type Lang } from "../room/roomSchemas";

type Values = { speakLang: Lang | null; listenLang: Lang | null };
const fields = [
  ["speakLang", "내가 말할 언어"],
  ["listenLang", "통역을 들을 언어"],
] as const;

export function LanguageSelects({
  values,
  onChange,
}: {
  values: Values;
  onChange: (change: Partial<Record<keyof Values, Lang>>) => void;
}) {
  return fields.map(([key, label]) => (
    <label className="fld" key={key}>
      {label}
      <select
        className="rev-input"
        value={values[key] ?? ""}
        onChange={(event) =>
          onChange({ [key]: langSchema.parse(event.currentTarget.value) })
        }
      >
        {values[key] === null && (
          <option value="" disabled>
            선택해 주세요
          </option>
        )}
        {Object.entries(languages).map(([code, name]) => (
          <option key={code} value={code}>
            {name}
          </option>
        ))}
      </select>
    </label>
  ));
}
