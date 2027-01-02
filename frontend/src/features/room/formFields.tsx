import { useDisplay } from "../../shared/display/language";
import { useId, type ComponentProps, type ReactNode } from "react";
import { languages } from "./roomApi";
import { langSchema, type Lang } from "./roomSchemas";
import "./formFields.css";

/** 비워 두면 칸 바로 아래에 이유를 보여 주는 필수 입력 칸 */
export function RequiredField({
  label,
  error,
  ...input
}: { label: string; error?: string } & ComponentProps<"input">) {
  const { t } = useDisplay();
  const id = useId();
  return (
    <div className="room-wide required-field">
      <label>
        <span className="room-required">{t(label)}</span>
        <input
          {...input}
          required
          aria-invalid={!!error}
          aria-describedby={error ? id : undefined}
        />
      </label>
      {error && (
        <p className="room-error" id={id}>
          {t(error)}
        </p>
      )}
    </div>
  );
}

/** 몇 개뿐인 값을 바로 눌러 고른다. */
export function Choice<T extends string>({
  label,
  name,
  options,
  value,
  disabled,
  soft,
  onChange,
}: {
  label: string;
  name: string;
  options: readonly { value: T; text: ReactNode; lang?: string }[];
  value: T;
  disabled?: boolean;
  /** 옆에 더 중요한 보라색 버튼이 있으면 고른 값을 옅게 칠한다. */
  soft?: boolean;
  /** 이미 고른 값을 다시 눌러도 불린다. */
  onChange: (value: T) => void;
}) {
  const { t } = useDisplay();
  return (
    <div
      className={"pp-choice" + (soft ? " pp-soft" : "")}
      role="radiogroup"
      aria-label={t(label)}
    >
      {options.map((option) => (
        <label key={option.value}>
          <input
            type="radio"
            name={name}
            value={option.value}
            checked={value === option.value}
            disabled={disabled}
            onChange={() => onChange(option.value)}
            // 이미 고른 값을 다시 누르면 change가 오지 않는다. 듣기 언어는 이때 내 언어를 따라가게 한다.
            onClick={() => onChange(option.value)}
          />
          <span lang={option.lang}>
            {typeof option.text === "string" && !option.lang
              ? t(option.text)
              : option.text}
          </span>
        </label>
      ))}
    </div>
  );
}

const minCapacity = 2;
const maxCapacity = 10;

export function Capacity({
  value,
  onChange,
}: {
  value: number;
  onChange: (value: number) => void;
}) {
  const { t } = useDisplay();
  const id = useId();
  // disabled로 막으면 끝 값에 닿는 순간 키보드 위치를 잃으므로 aria-disabled로 알린다.
  const step = (label: string, sign: string, next: number) => (
    <button
      type="button"
      aria-label={t(label)}
      aria-disabled={next < minCapacity || next > maxCapacity}
      onClick={() =>
        onChange(Math.min(maxCapacity, Math.max(minCapacity, next)))
      }
    >
      {sign}
    </button>
  );
  return (
    <div className="room-capacity" role="group" aria-labelledby={id}>
      <span id={id}>{t("최대 인원")}</span>
      <div>
        {step("한 명 줄이기", "−", value - 1)}
        <output aria-live="polite">
          {value}
          {t("명")}
        </output>
        {step("한 명 늘리기", "+", value + 1)}
      </div>
      <input type="hidden" name="capacity" value={value} />
    </div>
  );
}

/** 몇 개뿐인 언어를 바로 눌러 고른다. */
export function LanguageChoice({
  langs = langSchema.options,
  ...choice
}: { langs?: readonly Lang[] } & Omit<
  ComponentProps<typeof Choice<Lang>>,
  "options"
>) {
  return (
    <Choice
      {...choice}
      options={langs.map((lang) => ({
        value: lang,
        text: languages[lang],
        lang,
      }))}
    />
  );
}
