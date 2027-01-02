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
export function translate(locale: Locale, source: string): string {
  if (locale === "ko" || !Object.hasOwn(copy, source)) return source;
  const entry = copy[source as keyof typeof copy];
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
  t: (key: string) => key,
});
export function useDisplay() {
  return useContext(DisplayContext);
}
