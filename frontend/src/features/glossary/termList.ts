import { langSchema, type Term } from "../room/roomSchemas";
import type { GlossaryTerm } from "./roomTerms";

export type Viewer = "ko" | "en";
type Language = Term["sourceLang"];
type Word = { sourceLang: Language; sourceText: string };

// 서버와 워커는 띄어쓰기와 대소문자만 다르면 같은 용어로 본다.
const plain = (text: string) => text.replace(/\s+/g, "").toLowerCase();
// 받침과 다음 글자의 첫소리는 같은 자판이다. 차례대로 짝지었다.
const finals = [..."악앆안앋알암압앗았앙앚앛앜앝앞앟"].map(
  (syllable) => syllable.normalize("NFD")[2],
);
const starts = [..."가까나다라마바사싸아자차카타파하"].map(
  (syllable) => syllable.normalize("NFD")[0],
);
/** 글자를 누른 순서대로 푼다. “하늘”을 치는 사이의 “ㅎ”과 “한”으로도 찾을 수 있다. */
export const typed = (text: string) =>
  [...plain(text).normalize("NFKD")]
    .map((letter) => starts[finals.indexOf(letter)] ?? letter)
    .join("");
export const isSameWord = (a: string, b: string) => plain(a) === plain(b);
export const wordKey = ({ sourceLang, sourceText }: Word) =>
  sourceLang + ":" + plain(sourceText);
export const lookup = <T extends Word>(terms: T[] | undefined, key: string) =>
  terms?.find((term) => wordKey(term) === key);

/** 찾는 말이 용어나 번역에 있으면 word, 뜻에만 있으면 meaning이다. */
export function matchOf(term: GlossaryTerm, query: string) {
  const wanted = plain(query);
  const has = (text: string | null) => plain(text ?? "").includes(wanted);
  if (has(term.sourceText) || Object.values(term.translations).some(has))
    return "word";
  return has(term.meaning) ? "meaning" : null;
}

const initials = "ㄱㄱㄴㄷㄷㄹㅁㅂㅂㅅㅅㅇㅈㅈㅊㅋㅌㅍㅎ";
/** 연락처처럼 묶을 첫 글자. 된소리는 예사소리에 넣고, 숫자와 기호는 #으로 모은다. */
export function letterOf(text: string) {
  const syllable = text.charCodeAt(0) - 0xac00;
  if (syllable >= 0 && syllable < 11172)
    return initials[Math.floor(syllable / 588)];
  return /^[a-z]/i.test(text) ? text[0].toUpperCase() : "#";
}

export const targetOf = (source: Language): Language =>
  source === "ko" ? "en" : "ko";

/**
 * 펼친 칸에서 먼저 고칠 번역의 언어. 내가 듣는 언어의 번역이 이상해서 여는 일이 많다.
 * 내가 듣는 언어로 적힌 용어면 기본 언어를, 그 번역이 없으면 있는 번역을 고른다.
 */
export function openingTarget(
  term: { sourceLang: Language; translations: Record<string, string> },
  listenLang?: Language,
): Language {
  if (listenLang && listenLang !== term.sourceLang) return listenLang;
  const usual = targetOf(term.sourceLang);
  if (term.translations[usual]) return usual;
  const [written] = langSchema.options.filter(
    (lang) => term.translations[lang],
  );
  return written ?? usual;
}

/** 지금 쓰는 번역. 별명의 번역은 그 사람의 닉네임이라, 별명을 용어로 바꿀 때 이어 쓰지 않는다. */
export const writtenIn = (term: Draft["seen"], lang: Language) =>
  (!term?.aliasOf && term?.translations[lang]) || "";

export const languageNames = {
  ko: "한국어",
  en: "영어",
  ja: "일본어",
  zh: "중국어",
};

/** 고치거나 새로 적는 칸의 내용 */
export type Draft = {
  /** 펼친 줄의 용어. 새 용어면 비어 있다. */
  id: string;
  /** 펼칠 때마다 다른 번호. 닫은 칸이 기다리던 AI 번역을 다시 연 칸에 넣지 않게 한다. */
  opening: number;
  /** 펼쳤을 때 방에 있던 용어. 그사이 다른 사람이 지우고 새로 등록한 용어를 지우지 않게 한다. */
  termId?: string;
  /** 이 내용을 적을 때 방의 게임. 저장할 때 보내, 그사이 바뀐 게임의 용어로 저장되지 않게 한다. */
  game: string;
  /** 적는 사이 방의 게임이 바뀌었다. 쓰는 곳을 다시 확인하게 한다. */
  moved?: boolean;
  sourceText: string;
  sourceLang: Language;
  /** 고치고 있는 번역의 언어 */
  targetLang: Language;
  translation: string;
  meaning: string;
  /** 별명 태그를 골랐다. 누구인지 고르기 전이면 안이 비어 있다. */
  alias?: { participantId?: string };
  /** 쓰는 곳을 골랐으면 모든 게임에서 쓸지. 고르지 않았으면 비어 있다. */
  allGames?: boolean;
  /** 처음 펼쳤을 때의 뜻. 사용자가 뜻을 바꿨는지 가린다. */
  openedMeaning: string;
  /** 화면에 보여 준 지금 값. 번역은 저장할 때 서버의 값과 비교한다. */
  seen?: Pick<GlossaryTerm, "translations" | "meaning" | "aliasOf">;
  /** AI가 만든 번역을 손대지 않은 상태 */
  fromAi?: boolean;
  /** 저장하려다 다른 사람이 바꾼 것을 알았다. 지금 값을 보여 준다. */
  conflicted?: boolean;
};

export type Row = {
  key: string;
  term: GlossaryTerm;
  /** 먼저 보여 줄 말. 보는 사람이 읽는 언어의 말이다. */
  lead: string;
  side: string;
  letter: string;
};

/**
 * 한국어를 쓰면 한국어와 ㄱㄴㄷ순, 영어를 쓰면 영어와 ABC순으로 줄을 세운다.
 *
 * @param reader 번역이 여러 언어로 있을 때 하나만 보여 줄 언어. 없으면 모두 보여 준다.
 */
export function toRows(
  terms: GlossaryTerm[],
  viewer: Viewer,
  reader?: Language,
): Row[] {
  const order = new Intl.Collator(viewer);
  return terms
    .map((term) => {
      const translated =
        term.sourceLang === viewer ? "" : term.translations[viewer];
      const lead = translated || term.sourceText;
      return {
        key: wordKey(term),
        term,
        lead,
        side: translated
          ? term.sourceText
          : term.aliasOf ||
            (reader && term.translations[reader]) ||
            Object.values(term.translations).join(" · "),
        letter: letterOf(lead),
      };
    })
    .sort(
      (a, b) =>
        Number(a.letter === "#") - Number(b.letter === "#") ||
        order.compare(a.lead, b.lead) ||
        order.compare(a.side, b.side),
    );
}
