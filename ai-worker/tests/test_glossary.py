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
    ],
)
def test_소리가_비슷한_용어를_힌트로_찾는다(text: str, heard: str, word: str) -> None:
    assert find(text, word) == ([], [(heard, word)])


def test_그대로_나온_말을_다른_용어의_힌트로_쓰지_않는다() -> None:
    assert find("탱커 앞으로", "탱커", "갱커") == (["탱커"], [])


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
