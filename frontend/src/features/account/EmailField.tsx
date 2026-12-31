import { useId } from "react";
import { useSignup } from "./signupDraft";

export function EmailField({
  error,
  readOnly = false,
  value,
  onChange,
}: {
  error: string;
  readOnly?: boolean;
  value: string;
  onChange?: () => void;
}) {
  const id = useId();
  return (
    <div className="fld">
      <label className="lb" htmlFor={id}>
        이메일
      </label>
      <input
        id={id}
        className="rev-input"
        name="email"
        type="email"
        autoComplete="username"
        autoCapitalize="none"
        spellCheck={false}
        placeholder="name@example.com"
        required
        readOnly={readOnly}
        value={value}
        aria-invalid={!!error}
        aria-describedby={error ? id + "-error" : undefined}
        onChange={(event) => {
          useSignup.setState({ email: event.currentTarget.value });
          onChange?.();
        }}
      />
      {error && (
        <p className="entry-error" role="alert" id={id + "-error"}>
          {error}
        </p>
      )}
    </div>
  );
}
