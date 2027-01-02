import { useMutation } from "@tanstack/react-query";
import { useId, useState, type ReactNode } from "react";
import { nameLengthError } from "../room/roomApi";
import "./profile.css";

type Field = {
  label: string;
  limit: number;
  saved: string | null | undefined;
  multiline?: boolean;
  placeholder?: string;
};

/**
 * 비워도 되는 프로필 글을 고친다. 고친 칸만 보내서 다른 기기가 바꾼 칸을 이 화면의 옛 값으로 덮지 않는다.
 */
export function ProfileForm<K extends string>({
  fields,
  save,
  message,
  done,
  children,
}: {
  fields: Record<K, Field>;
  save: (change: Partial<Record<K, string>>) => Promise<unknown>;
  message: (error: unknown) => string;
  done: string;
  children?: ReactNode;
}) {
  const id = useId();
  const [input, setInput] = useState<Partial<Record<K, string>>>({});
  const names = Object.keys(fields) as K[];
  const change: Partial<Record<K, string>> = {};
  for (const name of names) {
    const value = input[name]?.trim();
    if (value !== undefined && value !== (fields[name].saved ?? ""))
      change[name] = value;
  }
  const changed = Object.keys(change).length > 0;
  const tooLong = (name: K) =>
    nameLengthError(change[name] ?? "", fields[name].limit);
  const saving = useMutation({
    mutationFn: save,
    networkMode: "always",
    // 저장하는 동안 더 고친 칸은 남긴다.
    onSuccess: (_, sent) =>
      setInput((now) => {
        const rest = { ...now };
        for (const name of names)
          if (rest[name]?.trim() === sent[name]) delete rest[name];
        return rest;
      }),
  });
  return (
    <form
      className="pp-stack web-settings-form profile-form"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (changed && !saving.isPending && !names.some(tooLong))
          saving.mutate(change);
      }}
    >
      {names.map((name) => {
        const { label, limit, saved, multiline, placeholder } = fields[name];
        const value = input[name] ?? saved ?? "";
        const wrong = tooLong(name);
        const Input = multiline ? "textarea" : "input";
        return (
          <label className="fld" key={name}>
            <span className="profile-label">
              {label}
              <small aria-hidden="true">
                {value.trim().length}/{limit}
              </small>
            </span>
            <Input
              className="rev-input"
              name={name}
              aria-label={label}
              autoComplete="off"
              placeholder={placeholder}
              value={value}
              aria-invalid={!!wrong}
              aria-describedby={wrong ? id + name : undefined}
              onChange={(event) => {
                const next = event.currentTarget.value;
                setInput((now) => ({ ...now, [name]: next }));
                if (!saving.isPending) saving.reset();
              }}
            />
            {wrong && (
              <span role="alert" id={id + name}>
                {wrong}
              </span>
            )}
          </label>
        );
      })}
      {children}
      {saving.isError ? (
        <p role="alert">{message(saving.error)}</p>
      ) : (
        saving.isSuccess && !changed && <p role="status">{done}</p>
      )}
      <button
        type="submit"
        className="btn pri"
        disabled={saving.isPending || !changed}
      >
        {saving.isPending ? "저장 중…" : "저장"}
      </button>
    </form>
  );
}
