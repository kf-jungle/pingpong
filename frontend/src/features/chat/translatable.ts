import type { Lang } from "../room/roomSchemas";

// 가나 없이 한자만 있으면 중국어인지 일본어인지 알기 어렵다. 일본어 글이 가나 없이 이만큼 길어지는 일은 드물다.
const CHINESE_ONLY = 10;

/**
 * 글자 종류만 봐도 읽는 사람의 언어인 글은 `false`로 걸러 번역을 요청하지 않는다.
 *
 * 애매하면 `true`로 답한다. 정말 번역이 필요한지는 AI가 정하고, 서버가 그 답을 기억한다.
 */
export function mayNeedTranslation(text: string, lang: Lang) {
  const letters =
    text.replace(/<@[^<>\s]+>|https?:\/\/[!-~]+/g, " ").match(/\p{L}/gu) ?? [];
  const count = (script: RegExp) =>
    letters.filter((c) => script.test(c)).length;
  const hangul = count(/\p{sc=Hangul}/u);
  // 장음 기호(ー)까지 가나로 센다.
  const kana = count(/[\p{scx=Hira}\p{scx=Kana}]/u);
  const han = count(/\p{sc=Han}/u);
  const readable = {
    ko: hangul,
    // 한국어, 일본어, 중국어 글에는 영어 낱말이 흔히 섞인다.
    en: hangul + kana + han ? 0 : count(/\p{sc=Latin}/u),
    ja: kana ? kana + han : 0,
    zh: !hangul && !kana && han >= CHINESE_ONLY ? han : 0,
  }[lang];
  return readable * 2 < letters.length;
}
