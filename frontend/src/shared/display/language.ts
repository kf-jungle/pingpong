import { createContext, useContext } from "react";
import { copy } from "./copy";

export const names = {
  ko: "한국어",
  en: "English",
  ja: "日本語",
  zh: "简体中文",
};
export type Locale = keyof typeof names;
export type Choice = Locale | "auto";
export const storageKey = "pingpong.displayLanguage";
export function choice(value: string | null): Choice {
  return value && Object.hasOwn(names, value) ? (value as Locale) : "auto";
}
export function deviceLocale(tag: string): Locale {
  const detected = choice(tag.toLowerCase().split(/[-_]/)[0]);
  return detected === "auto" ? "en" : detected;
}
export function translate(
  locale: Locale,
  source: string,
  ...values: (string | number)[]
): string {
  const text = lookup(locale, source);
  if (!values.length) return text;
  return text.replace(/\{(\d+)\}/g, (token, index) =>
    String(values[Number(index)] ?? token),
  );
}
function lookup(locale: Locale, source: string): string {
  if (locale === "ko" || !Object.hasOwn(copy, source)) return source;
  const entry = copy[source];
  return (
    entry[locale === "en" ? 0 : locale === "ja" ? 1 : 2] || entry[0] || source
  );
}
export const DisplayContext = createContext({
  locale: "ko" as Locale,
  selected: "auto" as Choice,
  preview: (() => {
    throw new Error("Missing DisplayProvider");
  }) as (value: Choice) => void,
  t: (key: string, ...values: (string | number)[]) =>
    translate("ko", key, ...values),
});
export function useDisplay() {
  return useContext(DisplayContext);
}
