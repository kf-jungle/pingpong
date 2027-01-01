import pytest

from interpretation.stages.glossary import Term, find_terms


def term(word: str, lang: str = "ko") -> Term:
    return Term(word, "GAME", word, lang, {"en" if lang == "ko" else "ko": "뜻"})


def find(text: str, *words: str, lang: str = "ko") -> tuple[list[str], list[tuple[str, str]]]:
    exact, similar = find_terms(text, tuple(term(word, lang) for word in words), lang)
    return [t.term_id for t in exact], [(s.heard, s.term.term_id) for s in similar]


def test_띄어쓰기가_달라도_그대로_나온_용어를_찾는다() -> None:
    assert find("3 렙 뚝배기 남는 사람?", "3렙", "뚝배기", "보급") == (["3렙", "뚝배기"], [])


@pytest.mark.parametrize(
    ("text", "heard", "word"),
    [
        ("복음 먹으러 가지 말고 집 안에 있어.", "복음", "보급"),
        ("선광 터지면 그때 들어가.", "선광", "섬광"),
        ("이번 라운드는 세이버하자", "세이버", "세이브"),
        ("사배 필요한 사람?", "사배", "4배"),
        ("삼 랩 가방 있어", "삼랩", "3렙"),
        ("이조끼 남아", "이조끼", "2조끼"),
        ("잠깐,사배 필요한 사람?", "사배", "4배"),
    ],
)
def test_소리가_비슷한_용어를_힌트로_찾는다(text: str, heard: str, word: str) -> None:
    assert find(text, word) == ([], [(heard, word)])


def test_그대로_나온_말을_다른_용어의_힌트로_쓰지_않는다() -> None:
    assert find("탱커 앞으로", "탱커", "갱커") == (["탱커"], [])
    assert find("보급이 가방 옆에 있어", "보급", "2가방") == (["보급"], [])


def test_한_글자_용어도_대소문자를_구분하지_않는다() -> None:
    assert find("A 가자", "a") == (["a"], [])


def test_숫자가_다른_용어는_힌트로_쓰지_않는다() -> None:
    assert find("4배 있어? 사배 줘.", "3배", "4배") == (["4배"], [])
    assert find("15배 줘", "1배") == ([], [])
    assert find("M21 있어?", "M22") == ([], [])
    assert find("이조끼 말고 삼조키 줘.", "2조끼", "3조끼") == (
        [],
        [("이조끼", "2조끼"), ("삼조키", "3조끼")],
    )


@pytest.mark.parametrize(
    ("text", "word"),
    [
        ("탄 없어", "오탄"),
        ("야 탄 줘", "5탄"),
        ("오, 탄 있다", "5탄"),
        ("갑자기 튀어나왔어", "3갑"),
        ("친구 탄 차 어디야?", "9탄"),
        ("이 조끼 먹을 사람?", "2조끼"),
        ("삼각 지붕 위에 적 있어", "3갑"),
        ("사백 미터 앞에 있어", "4배"),
    ],
)
def test_우연히_소리가_겹친_말은_힌트로_쓰지_않는다(text: str, word: str) -> None:
    assert find(text, word) == ([], [])


def test_비슷한_용어는_가까운_순서로_세_개까지만_준다() -> None:
    _, similar = find("복음 선광 세이버 능성", "보급", "섬광", "세이브", "능선")

    assert len(similar) == 3


@pytest.mark.parametrize(
    ("text", "found"), [("피 30 남았어", True), ("피가 없어", True), ("피해서 가", False)]
)
def test_한_글자_용어는_다른_말_속에서_찾지_않는다(text: str, found: bool) -> None:
    assert find(text, "피") == (["피"] if found else [], [])


def test_영어_용어는_낱말_단위로만_찾고_비슷한_말은_찾지_않는다() -> None:
    assert find("Smoke the ridge", "smoke", "rid", "bridge", lang="en") == (["smoke"], [])


@pytest.mark.parametrize(
    ("text", "word", "lang", "found"),
    [
        ("M249あるよ", "M24", "ja", False),
        ("这里有M249", "M24", "zh", False),
        ("M24あるよ", "M24", "ja", True),
        ("13倍じゃなくて", "3倍", "ja", False),
        ("3倍ください", "3倍", "ja", True),
        ("我有Kar98K", "98K", "zh", True),
        ("去P城", "P城", "zh", True),
        ("去VIP城", "P城", "zh", False),
        ("13배 말고", "3배", "ko", False),
        ("M249 있어", "M24", "ko", False),
        ("M24 있어", "M24", "ko", True),
    ],
)
def test_띄어_쓰지_않는_언어도_숫자와_영어는_중간에서_자르지_않는다(
    text: str, word: str, lang: str, found: bool
) -> None:
    assert find(text, word, lang=lang) == ([word] if found else [], [])
