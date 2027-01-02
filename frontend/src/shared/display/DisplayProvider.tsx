import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowRight, Languages } from "lucide-react";
import {
  choice,
  deviceLocale,
  DisplayContext,
  names,
  storageKey,
  translate,
  useDisplay,
  type Choice,
} from "./language";
import "./language.css";
function initial(): Choice {
  try {
    return choice(localStorage.getItem(storageKey));
  } catch {
    return "auto";
  }
}
function device() {
  return deviceLocale(navigator.language ?? "en");
}
export function DisplayProvider({ children }: { children: ReactNode }) {
  const [saved, save] = useState(initial);
  const [draft, preview] = useState<Choice | null>(null);
  const [automatic, detect] = useState(device);
  const [failed, storageFailed] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const selected = draft ?? saved;
  const previous = saved === "auto" ? automatic : saved;
  const locale = selected === "auto" ? automatic : selected;
  const value = useMemo(
    () => ({
      locale,
      selected,
      preview,
      t: (key: string, ...values: (string | number)[]) =>
        translate(locale, key, ...values),
    }),
    [locale, selected],
  );
  useEffect(() => {
    const update = () => detect(device());
    const sync = (event: StorageEvent) => {
      if (event.key === storageKey || event.key === null) save(initial());
    };
    window.addEventListener("languagechange", update);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("languagechange", update);
      window.removeEventListener("storage", sync);
    };
  }, []);
  useEffect(() => {
    document.documentElement.lang = locale === "zh" ? "zh-Hans" : locale;
  }, [locale]);
  useEffect(() => {
    if (draft && dialog.current && !dialog.current.open) {
      if (dialog.current.showModal) dialog.current.showModal();
      else dialog.current.open = true;
    }
  }, [draft]);
  function confirm() {
    try {
      localStorage.setItem(storageKey, selected);
      storageFailed(false);
    } catch {
      storageFailed(true);
    }
    save(selected);
    preview(null);
  }
  const both = (key: string) =>
    previous === locale ? (
      value.t(key)
    ) : (
      <>
        <span lang={previous}>{translate(previous, key)}</span>
        <span lang={locale}>{value.t(key)}</span>
      </>
    );
  return (
    <DisplayContext.Provider value={value}>
      {children}
      {draft && (
        <dialog
          ref={dialog}
          className="display-confirm"
          aria-labelledby="display-question"
          onCancel={() => preview(null)}
        >
          <div className="display-pair">
            <Languages size={17} aria-hidden />
            {previous !== locale && (
              <>
                <span lang={previous}>{names[previous]}</span>
                <ArrowRight size={15} aria-hidden />
              </>
            )}
            <strong lang={locale}>
              {selected === "auto" ? value.t("기기 언어 따르기") + " · " : ""}
              {names[locale]}
            </strong>
          </div>
          <h2 id="display-question">{both("이 화면 언어를 사용할까요?")}</h2>
          <footer>
            <button onClick={() => preview(null)}>{both("취소")}</button>
            <button onClick={confirm}>{both("저장")}</button>
          </footer>
        </dialog>
      )}
      {failed && (
        <button
          role="status"
          className="display-warning"
          onClick={() => storageFailed(false)}
        >
          {value.t("기기에 저장할 수 없어 이번에만 적용했어요.")}
        </button>
      )}
    </DisplayContext.Provider>
  );
}
export function DisplaySelect({ entry = false }: { entry?: boolean }) {
  const { t, selected, preview } = useDisplay();
  return (
    <label
      className={entry ? "display-picker display-entry" : "display-picker"}
    >
      <Languages size={17} aria-hidden />
      {!entry && t("화면 언어")}
      <select
        aria-label={t("화면 언어")}
        value={selected}
        onChange={(e) => preview(choice(e.target.value))}
      >
        <option value="auto">{t("기기 언어 따르기")}</option>
        {Object.entries(names).map(([code, label]) => (
          <option key={code} value={code} lang={code}>
            {label}
          </option>
        ))}
      </select>
    </label>
  );
}
