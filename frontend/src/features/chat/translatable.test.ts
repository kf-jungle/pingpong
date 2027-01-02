import { expect, test } from "vitest";
import { mayNeedTranslation } from "./translatable";

test.each([
  ["ko", "9시에 모여요"],
  ["ko", "배그 한 판 ㄱㄱ gg"],
  ["ko", "ㅋㅋㅋ"],
  ["en", "Let's meet at 9"],
  ["en", "café"],
  ["ja", "9時に集まろう"],
  ["ja", "サーバーに入って"],
  ["zh", "我们九点在这里集合一起玩吧"],
] as const)("%s로 읽는 사람에게 이미 그 언어인 글: %s", (lang, text) => {
  expect(mayNeedTranslation(text, lang)).toBe(false);
});

test.each([
  ["ko", "Let's meet at 9"],
  ["ko", "9時に集まろう"],
  ["en", "9시에 모여요"],
  // 영어 낱말이 섞여도 한국어 글이다.
  ["en", "discord 들어와"],
  // 네 언어가 아닌 말은 AI가 정한다.
  ["en", "Привет"],
  ["ko", "สวัสดี"],
  ["ja", "我们九点在这里集合一起玩吧"],
  ["zh", "9時に集まろう"],
  ["zh", "9시에 모여요"],
] as const)("%s로 읽는 사람에게 번역이 필요한 글: %s", (lang, text) => {
  expect(mayNeedTranslation(text, lang)).toBe(true);
});

test.each(["ja", "zh"] as const)(
  "한자만 있는 짧은 글은 %s로 읽는 사람도 AI에 물어본다",
  (lang) => {
    expect(mayNeedTranslation("大丈夫", lang)).toBe(true);
  },
);

test.each(["<@u_english>", "https://example.test/invite", "12:30 👍", ""])(
  "번역할 말이 없는 글: %s",
  (text) => {
    for (const lang of ["ko", "en", "ja", "zh"] as const)
      expect(mayNeedTranslation(text, lang)).toBe(false);
  },
);

test("멘션과 주소의 영문은 글의 언어로 세지 않는다", () => {
  expect(mayNeedTranslation("<@u_abcdefghijkl> 안녕", "ko")).toBe(false);
  expect(mayNeedTranslation("https://example.test/abcdef 봐", "ko")).toBe(
    false,
  );
});
