import { useDisplay } from "../../shared/display/language";
import { useId, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { passwordHint } from "./accountRules";

/** 두 번 입력받는 대신 입력한 값을 직접 볼 수 있게 한다. */
export function PasswordField({
  label,
  value,
  onChange,
  error,
  isNew = false,
  account,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  isNew?: boolean;
  /** 이메일 칸이 없는 화면에서 비밀번호 관리자가 어느 계정인지 알게 한다. */
  account?: string | null;
}) {
  const { t } = useDisplay();
  const id = useId();
  const [shown, setShown] = useState(false);
  const Icon = shown ? EyeOff : Eye;
  return (
    <div className="fld">
      <label className="lb" htmlFor={id}>
        {t(label)}
      </label>
      {account && (
        <input hidden readOnly autoComplete="username" value={account} />
      )}
      <div className="row password-row">
        <input
          id={id}
          className="rev-input"
          type={shown ? "text" : "password"}
          autoComplete={isNew ? "new-password" : "current-password"}
          autoCapitalize="none"
          spellCheck={false}
          required
          value={value}
          aria-invalid={!!error}
          aria-describedby={error || isNew ? id + "-note" : undefined}
          onChange={(event) => onChange(event.currentTarget.value)}
        />
        <button
          type="button"
          className="btn"
          aria-label={t("{label} 보기").replace("{label}", t(label))}
          aria-pressed={shown}
          onClick={() => setShown(!shown)}
        >
          <Icon size={18} aria-hidden="true" />
        </button>
      </div>
      {error ? (
        <p className="entry-error" role="alert" id={id + "-note"}>
          {t(error)}
        </p>
      ) : (
        isNew && (
          <p className="hint" id={id + "-note"}>
            {t(passwordHint)}
          </p>
        )
      )}
    </div>
  );
}
