import { langSchema, type Lang } from "./roomSchemas";

const languageKey = "pingpong:room:languages";

function browserLanguage(): Lang {
  for (const tag of navigator.languages) {
    const lang = langSchema.safeParse(tag.split("-")[0].toLowerCase());
    if (lang.success) return lang.data;
  }
  return "ko";
}

export function savedLanguages() {
  const lang = browserLanguage();
  const defaults = { speakLang: lang, listenLang: lang };
  try {
    const raw = localStorage.getItem(languageKey);
    if (!raw) return defaults;
    const saved = JSON.parse(raw);
    return {
      speakLang: langSchema.parse(saved?.speakLang),
      listenLang: langSchema.parse(saved?.listenLang),
    };
  } catch {
    // 이전 값이 잘못됐거나 저장소가 차단돼도 새로 입장할 수 있다.
    return defaults;
  }
}

export function rememberLanguages(speakLang: Lang, listenLang: Lang) {
  try {
    localStorage.setItem(
      languageKey,
      JSON.stringify({ speakLang, listenLang }),
    );
  } catch {
    // 언어 저장 실패로 이미 성공한 입장을 재시도하지 않는다.
    return;
  }
}
