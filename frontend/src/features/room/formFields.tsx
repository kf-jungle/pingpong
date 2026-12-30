import { useId, type ComponentProps } from "react";
import { languages } from "./roomApi";
import { langSchema, type Lang } from "./roomSchemas";
import "./formFields.css";

/** 비워 두면 칸 바로 아래에 이유를 보여 주는 필수 입력 칸 */
export function RequiredField({
  label,
  error,
  ...input
}: { label: string; error?: string } & ComponentProps<"input">) {
  const id = useId();
  return (
    <div className="room-wide required-field">
      <label>
        <span className="room-required">{label}</span>
        <input
          {...input}
          required
          aria-invalid={!!error}
          aria-describedby={error ? id : undefined}
        />
      </label>
      {error && (
        <p className="room-error" id={id}>
          {error}
        </p>
      )}
    </div>
  );
}

/** 몇 개뿐인 언어를 바로 눌러 고른다. */
export function LanguageChoice({
  label,
  name,
  langs = langSchema.options,
  value,
  disabled,
  onChange,
}: {
  label: string;
  name: string;
  langs?: readonly Lang[];
  value: Lang;
  disabled?: boolean;
  /** 이미 고른 언어를 다시 눌러도 불린다. */
  onChange: (lang: Lang) => void;
}) {
  return (
    <div className="pp-choice" role="radiogroup" aria-label={label}>
      {langs.map((lang) => (
        <label key={lang}>
          <input
            type="radio"
            name={name}
            value={lang}
            checked={value === lang}
            disabled={disabled}
            onChange={() => onChange(lang)}
            // 이미 고른 언어를 다시 누르면 change가 오지 않는다. 듣기 언어는 이때 내 언어를 따라가게 한다.
            onClick={() => onChange(lang)}
          />
          <span lang={lang}>{languages[lang]}</span>
        </label>
      ))}
    </div>
  );
}
