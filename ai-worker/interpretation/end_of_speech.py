"""인식한 글의 끝말을 보고 말끝을 더 기다릴지 정한다."""

import re

# 말이 덜 끝났으면 무음이 이 길이가 될 때까지 다음 말을 기다린다.
# 합성 음성에서 0.8초 쉬고 이어 말한 금지문은 0.76~0.96초 뒤에 감지됐다.
# shortcut: 더 길게 쉬면 앞부분만 통역된다. 실제 목소리로 잰 뒤 조절한다.
UNFINISHED_SILENCE_SECONDS = 1.2

_TRAILING_MARKS = re.compile(r"[\W_]+$")
_KO_JOINING = re.compile(r"(?:고|면|는데|은데|니까|려고|다가|거나|아서|어서|나서|해서)$")
_KO_WORDS = frozenset("안 못 절대 그리고 근데 그래서 만약 만약에 아니면".split())
# "마"가 붙지 않는 "~지". "이지", "있지", "맞지"는 "움직이지 마", "맞지 마"와 겹쳐 넣지 않는다.
_KO_FINISHED = tuple("그렇지 당연하지 없지 좋지 아니지 거지 뭐지 누구지 어디지 언제지".split())
_EN_WORDS = frozenset(
    "don't dont do not never can't cannot won't shouldn't didn't and but so or the a an to of with "
    "because if when after before until i'll we i let's my your".split()
)


def is_unfinished(text: str, lang: str) -> bool:
    """이어질 말이 있을 것 같으면 `True`. 규칙이 없는 언어는 늘 끝난 말로 본다."""
    words = _TRAILING_MARKS.sub("", text).lower().replace("’", "'").split()
    if not words:
        return False
    last = words[-1]
    if lang == "en":
        return last in _EN_WORDS
    return lang == "ko" and (
        last in _KO_WORDS or _KO_JOINING.search(last) is not None or _may_be_prohibition(last)
    )


def _may_be_prohibition(word: str) -> bool:
    """금지문("들어가지 마")의 앞부분일 수 있는 "~지"인지 본다."""
    if not word.endswith("지") or word.endswith(_KO_FINISHED):
        return False
    if word.endswith("까지") and word != "까지":  # "여기까지"
        return False
    # 받침 ㅆ은 "봤지", "하겠지"처럼 끝난 말이라 "마"가 붙지 않는다. "있지 마"만 예외다.
    before = word[-2:-1]
    return before == "있" or not before or (ord(before) - ord("가")) % 28 != 20
