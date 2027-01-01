"""STT와 번역이 함께 쓰는 용어. Redis 용어집의 `terms`와 같은 모양이다."""

import re
from dataclasses import dataclass

from rapidfuzz import process
from rapidfuzz.distance import Levenshtein


@dataclass(frozen=True)
class Term:
    term_id: str
    layer: str
    source_text: str
    source_lang: str
    translations: dict[str, str]

    def word_in(self, lang: str) -> str | None:
        """그 언어로 적은 말. 없으면 `None`이다."""
        return self.source_text if lang == self.source_lang else self.translations.get(lang)


@dataclass(frozen=True)
class SimilarTerm:
    """원문의 `heard`가 사실은 `term`일 수 있다는 힌트다."""

    heard: str
    term: Term


# 벤치마크의 한국어 문장 62개에서 정한 값이다. 0.6으로 낮추면 엉뚱한 용어가 7배로 늘었다.
_MIN_SIMILARITY = 0.7
_MAX_SIMILAR = 3

_LEADS = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ"
_VOWELS = "ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ"
_TAILS = " ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ"
# STT는 "4배"를 "사배"로 적기도 한다.
_DIGIT_SOUNDS = str.maketrans("0123456789", "영일이삼사오육칠팔구")
# 한 글자 용어("피")는 "피해" 같은 말에도 들어 있어서 조사만 붙을 수 있게 한다.
_PARTICLES = "(?:이|가|은|는|을|를|에|에서|로|도|만|랑)?"


def terms_between(terms: tuple[Term, ...], source_lang: str, target_lang: str) -> tuple[Term, ...]:
    """이 방향으로 번역할 때 쓸 용어만 남긴다.

    용어는 반대 방향으로도 쓰여서, 방에서 고친 말이 기본 용어의 번역과 겹칠 수 있다.
    같은 말이면 방에서 고친 것만, 그중에서도 말한 언어로 적은 것을 먼저 쓴다.
    """

    def rank(term: Term) -> int:
        return 0 if term.layer != "ROOM" else 1 if term.source_lang != source_lang else 2

    usable = [
        ("".join(word.split()).casefold(), term)
        for term in terms
        if (word := term.word_in(source_lang)) and term.word_in(target_lang)
    ]
    best: dict[str, int] = {}
    for word, term in usable:
        best[word] = max(best.get(word, 0), rank(term))
    return tuple(term for word, term in usable if rank(term) == best[word])


def find_terms(
    text: str, terms: tuple[Term, ...], source_lang: str
) -> tuple[list[Term], list[SimilarTerm]]:
    """원문에 그대로 나온 용어와, 잘못 들었을 수 있는 비슷한 용어를 나눠 찾는다."""
    exact = []
    rest = text
    for term in terms:
        pattern = _pattern(term.word_in(source_lang), source_lang)
        if pattern and pattern.search(text):
            exact.append(term)
            # 붙은 조사까지 지운다. 남기면 "보급이 가방 옆에"의 "이가방"이 "2가방"으로 잡힌다.
            rest = re.sub(rf"(?:{pattern.pattern})\w*", "\n", rest, flags=pattern.flags)
    others = [term for term in terms if term not in exact]
    return exact, _find_similar(rest, others) if source_lang == "ko" else []


def _pattern(word: str | None, lang: str) -> re.Pattern[str] | None:
    letters = "".join(word.split()) if word else ""
    if not letters:
        return None
    # STT가 띄어쓰기를 다르게 적어도 찾는다.
    body = r"\s*".join(map(re.escape, letters))
    if lang == "ko" and len(letters) == 1:
        return re.compile(rf"(?<!\w){body}(?={_PARTICLES}(?!\w))", re.IGNORECASE)
    if lang == "en":
        return re.compile(rf"(?<!\w){body}(?!\w)", re.IGNORECASE)
    # 숫자나 영어 한 덩어리를 중간에서 자르지 않는다. "M249"는 "M24"가, "13배"는 "3배"가 아니다.
    # 숫자와 영어가 맞닿은 곳은 막지 않는다. "Kar98K"를 "98K"로도 찾아야 한다.
    before, after = _run_of(letters[0]), _run_of(letters[-1])
    return re.compile(
        (f"(?<!{before})" if before else "") + body + (f"(?!{after})" if after else ""),
        re.IGNORECASE,
    )


def _run_of(char: str) -> str | None:
    """이 글자와 이어지면 한 덩어리로 읽히는 글자들."""
    if not char.isascii():
        return None
    return "[0-9]" if char.isdigit() else "[A-Za-z]" if char.isalpha() else None


def _find_similar(text: str, terms: list[Term]) -> list[SimilarTerm]:
    """한글을 자음과 모음으로 나눠 소리가 비슷한 말을 찾는다. 원문은 바꾸지 않는다."""
    segments = [part.split() for part in re.split(r"[^\w\s]|\n", text)]
    windows: dict[int, dict[str, str]] = {}
    found = []
    for term in terms:
        word = "".join(filter(str.isalnum, term.word_in("ko") or ""))
        if len(word) < 2:
            continue
        if len(word) not in windows:
            windows[len(word)] = _windows(segments, len(word))
        # "3갑"은 숫자를 빼면 한 글자라 "삼각"과도 비슷하다. 소리가 똑같을 때만 찾는다.
        cutoff = 1 if re.fullmatch("[0-9]+.", word) else _MIN_SIMILARITY
        match = process.extractOne(
            _to_jamo(word),
            {part: jamo for part, jamo in windows[len(word)].items() if _same_number(part, word)},
            scorer=Levenshtein.normalized_similarity,
            score_cutoff=cutoff,
        )
        if match:
            found.append((match[1], SimilarTerm(heard=match[2], term=term)))
    found.sort(key=lambda item: item[0], reverse=True)
    return [similar for _, similar in found[:_MAX_SIMILAR]]


def _same_number(heard: str, word: str) -> bool:
    """숫자가 다르면 다른 물건이다. "사배"는 "4배"일 수 있어도 "3배"는 아니다."""
    heard_numbers, numbers = re.findall("[0-9]+", heard), re.findall("[0-9]+", word)
    if heard_numbers and numbers:
        return heard_numbers == numbers
    lead = len(word) - len(word.lstrip("0123456789"))
    return _to_jamo(heard[:lead]) == _to_jamo(word[:lead])


def _windows(segments: list[list[str]], size: int) -> dict[str, str]:
    """용어보다 한 글자 짧거나 긴 조각까지, 조각마다 자음과 모음으로 나눈 값을 둔다.

    낱말 중간에서 시작하면 "친구 탄 차"의 "구탄"이 "9탄"으로 잡힌다.
    한 글자 조각은 너무 흔해서 만들지 않는다. "탄"만 나와도 "오탄"과 75% 비슷하다.
    따로 적힌 "이"는 대개 "이 조끼"처럼 가리키는 말이라 "2조끼"로 보지 않는다.
    """
    return {
        part: _to_jamo(part)
        for words in segments
        for start in range(len(words))
        if words[start] != "이"
        for rest in ["".join(words[start:])]
        for length in range(max(2, size - 1), min(size + 1, len(rest)) + 1)
        # "M249"를 "M24"까지만 잘라 비교하면 다른 총이 똑같은 말로 잡힌다.
        if not (run := _run_of(rest[length - 1])) or not re.match(run, rest[length:])
        for part in [rest[:length]]
    }


def _to_jamo(text: str) -> str:
    """숫자는 읽는 소리로 바꾼다. 소리 없는 첫 ㅇ은 빼고, 소리가 거의 같은 ㅔ와 ㅐ는 합친다."""
    jamo = []
    for char in text.translate(_DIGIT_SOUNDS):
        code = ord(char) - ord("가")
        if not 0 <= code < 11172:
            jamo.append(char.lower())
            continue
        lead, vowel, tail = code // 588, code % 588 // 28, code % 28
        jamo.append(_LEADS[lead].replace("ㅇ", ""))
        jamo.append(_VOWELS[vowel].replace("ㅔ", "ㅐ"))
        jamo.append(_TAILS[tail].strip())
    return "".join(jamo)
