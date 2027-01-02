import json
from dataclasses import asdict, replace
from pathlib import Path

import pytest

from interpretation.directive import Previous, Rules, Turn, classify_urgency, decide_directive

_EXAMPLES = Path(__file__).resolve().parents[2] / "docs/architecture/interpretation/examples.json"
_CASES = json.loads(_EXAMPLES.read_text(encoding="utf-8"))["directives"]
_KO = Rules(game="pubg", source_lang="ko")
_NOW = Turn(**_CASES[0]["current"])
_LAST = Turn(**_CASES[0]["previous"]["turn"])


@pytest.mark.parametrize(
    ("lang", "text"),
    [
        ("ko", "수류탄 날아온다"),
        ("ko", "발밑에 수류탄 떨어졌어"),
        ("ko", "수류탄! 수류탄!"),
        ("ko", "쏘지 마. 우리 팀이야."),
        ("en", "Grenade! Grenade!"),
        ("ko", "지금바로엎드려"),
        ("ko", "뒤에 뒤에 뒤에"),
        ("ko", "바로 뒤에 적 붙었어"),
        ("ko", "쏘지 마 우리 팀이야"),
        ("ko", "나 맞고 있어 빨리 커버해"),
        ("ko", "나 맞고 있어 지금 빨리 도와줘"),
        ("ko", "5초 남았어 빨리 해체해"),
        ("ko", "아까 수류탄 때문에 죽었잖아 지금 우리 뒤에 적 있어"),
        ("en", "GRENADE incoming"),
        ("en", "Get back now!"),
        ("en", "He’s right behind you"),
        ("en", "Don’t shoot, that’s our teammate"),
        ("en", "Nice play last round. Defuse now!"),
        ("en", "There's an enemy right behind us!"),
        ("en", "Enemies right behind us!"),
        ("en", "One right behind you!"),
        ("en", "Someone's right behind you!"),
        ("en", "I'm taking fire, he's right behind me!"),
        ("ko", "수류탄 날아온다, 맞으면 죽어!"),
        ("ko", "뒤에 적 붙었어, 들어가면 죽어!"),
        ("en", "Grenade incoming, fall back when you can!"),
        ("ko", "우리 팀 뒤에 한 명 붙었어!"),
        ("ko", "수류탄! 피해!"),
        ("ko", "빨리! 도망가!"),
        ("en", "Get back! Now!"),
        ("ko", "5초 남았어. 빨리 해체해."),
        ("ko", "나 맞고 있어. 빨리 커버해."),
        ("en", "I'm taking fire! Cover me!"),
    ],
)
def test_즉각적인_위험이나_지시만_외부_긴급을_켠다(lang: str, text: str) -> None:
    result = classify_urgency(text, game=None, source_lang=lang)
    assert result.classification == "URGENT"
    assert result.is_urgent is True
    assert result.rule_id.startswith("U")
    assert result.reason_code


@pytest.mark.parametrize(
    ("lang", "text"),
    [
        ("ko", "수류탄 세 개 있어"),
        ("ko", "아까 수류탄 맞고 죽었잖아"),
        ("ko", "어제 수류탄이 들어왔어"),
        ("ko", "다음 판에 어디 갈래"),
        ("ko", "방금 진짜 잘했어"),
        ("en", "We have two grenades"),
        ("en", "If a grenade lands, fall back"),
        ("ko", "저번 판에, 바로 뒤에 적 있었어"),
        ("ko", "전판에, 수류탄 날아와서 죽었어"),
        ("en", "Last round, he's right behind me and I died"),
    ],
)
def test_일반_규칙이_맞으면_미등록과_구분한다(lang: str, text: str) -> None:
    result = classify_urgency(text, game="pubg", source_lang=lang)
    assert result.classification == "NORMAL"
    assert result.rule_id.startswith("N") and result.rule_id != "NO_MATCH"
    assert result.reason_code
    assert result.is_urgent is False


@pytest.mark.parametrize(
    ("lang", "text"),
    [
        ("ko", "수류탄"),
        ("ko", "수류탄 떨어졌어"),
        ("ko", "쏘지 마"),
        ("ko", "확킬하지 마"),
        ("ko", "B 세 명"),
        ("ko", "발소리"),
        ("en", "Holding right"),
        ("en", "Don't shoot"),
        ("en", "One more heaven"),
    ],
)
def test_애매한_전술은_이유를_남기고_외부에는_일반으로_전달한다(lang: str, text: str) -> None:
    result = classify_urgency(text, game="valorant", source_lang=lang)
    assert result.classification == "UNCERTAIN"
    assert result.rule_id.startswith("C")
    assert result.reason_code
    assert result.is_urgent is False


def test_게임이_다르면_전용_규칙은_쓰지_않고_미등록_일반으로_남긴다() -> None:
    result = classify_urgency("스파이크", game="other", source_lang="ko")
    assert result.classification == "NORMAL"
    assert result.rule_id == "NO_MATCH"
    assert result.reason_code
    assert result.is_urgent is False
    other = classify_urgency("스파이크", game="valorant", source_lang="ko")
    assert other.classification == "UNCERTAIN"


@pytest.mark.parametrize("case", _CASES, ids=[item["name"] for item in _CASES])
def test_분담안의_정정과_단독_취소_필드를_그대로_반환한다(case: dict) -> None:
    previous = case["previous"]
    result = decide_directive(
        Turn(**case["current"]),
        Previous(turn=Turn(**previous["turn"]), pending=previous["pending"]),
        rules=_KO,
    )
    assert asdict(result) == case["expected"]


@pytest.mark.parametrize(
    "change",
    [
        {"room_id": "another"},
        {"worker_epoch": "another"},
        {"participant_id": "another"},
        {"speaker_sid": "another"},
        {"utterance_id": _NOW.utterance_id},
        {"sequence": _NOW.sequence},
        {"sequence": _NOW.sequence + 1},
        {"text": "보급품이 부족해"},
        {"text": ""},
    ],
)
def test_잘못된_후보는_명시적_취소에도_보존한다(change: dict) -> None:
    result = decide_directive(
        replace(_NOW, text="방금 지시 취소"),
        Previous(turn=replace(_LAST, **change), pending=True),
        rules=_KO,
    )
    assert result.action == "cancel_only"
    assert not result.is_cancel and result.cancel_target_id is None


@pytest.mark.parametrize("prior", [None, Previous(turn=_LAST, pending=False)])
def test_대상이_없거나_이미_들었어도_정정문은_번역한다(prior: Previous | None) -> None:
    result = decide_directive(_NOW, prior, rules=_KO)
    assert result.action == "translate"
    assert not result.is_cancel and result.cancel_target_id is None


@pytest.mark.parametrize(
    ("last", "now"),
    [
        ("들어가", "아니"),
        ("들어가", "취소하지 말고 계속 가자"),
        ("들어가", "취소할까"),
        ("빨리, 도망가!", "취소해요?"),
        ("들어가", "취소해요, 라고 말했어"),
        ("들어가", "아니, 아니, 쏘지 마"),
        ("우리 거 쏘지 마", "앞에 거 쏴"),
        ("들어가", "쏘지 마"),
        ("들어가", "수류탄 들어왔다"),
    ],
)
def test_정정_대상이_모호하거나_철회하지_않은_지시는_남긴다(last: str, now: str) -> None:
    result = decide_directive(
        replace(_NOW, text=now), Previous(turn=replace(_LAST, text=last), pending=True), rules=_KO
    )
    assert result.action == "translate"
    assert not result.is_cancel and result.cancel_target_id is None


def test_긴급한_정정이면_앞_지시만_취소하고_새_말은_번역한다() -> None:
    result = decide_directive(
        replace(_NOW, text="취소, 뒤로 빠져"), Previous(turn=_LAST, pending=True), rules=_KO
    )
    assert result.action == "translate"
    assert result.is_urgent and result.is_cancel
    assert result.cancel_target_id == _LAST.utterance_id


@pytest.mark.parametrize(
    ("lang", "text"),
    [
        ("ko", "바로 뒤에 적 없어"),
        ("ko", "우리 뒤에 적이 없는 것 같아"),
        ("en", "Don’t defuse now"),
        ("ko", "수류탄 들어왔다고 했어"),
        ("en", "He is not right behind you"),
        ("ko", "수류탄, 수류탄 없어"),
        ("en", "He is not, right behind you"),
        ("ko", "수류탄 날아온다, 라고 했어"),
        ("en", "Push now, he said."),
        ("ko", "저번 판에 죽었어, 수류탄 날아와서"),
        ("en", "Last round was crazy, he's right behind me and I died"),
        ("ko", "바로 뒤에 적, 없어"),
        ("ko", "바로 뒤에 한 명, 우리 팀이야"),
        ("en", "He's right behind you, our teammate"),
        ("en", "I'm here, right behind you!"),
        ("ko", "수류탄 날아온다, 아니네"),
    ],
)
def test_위험을_부정하거나_인용한_발화는_긴급으로_올리지_않는다(lang: str, text: str) -> None:
    result = classify_urgency(text, game="pubg", source_lang=lang)
    assert result.classification != "URGENT"
    assert result.is_urgent is False


def test_영어_정정도_동일한_행동이_확인돼야_앞말을_취소한다() -> None:
    prior = Previous(turn=replace(_LAST, text="Shoot now!"), pending=True)
    rules = Rules(game="valorant", source_lang="en")
    result = decide_directive(replace(_NOW, text="No, don't shoot"), prior, rules=rules)
    assert result.action == "translate"
    assert result.is_cancel and result.cancel_target_id == _LAST.utterance_id
    other = decide_directive(replace(_NOW, text="No, don't push"), prior, rules=rules)
    assert not other.is_cancel and other.cancel_target_id is None


@pytest.mark.parametrize(
    "text",
    [
        "지금 들어가?",
        "지금 들어가, 말아?",
        "Push now, or wait?",
        "Push now, yes or no?",
        "Get back, now?",
        "수류탄, 피해?",
        "If they push, get back now!",
        "수류탄이 오면, 빨리 도망가!",
        "He said, get back now!",
        "There's no enemy right behind us!",
        "Two teammates right behind me!",
        "바로 뒤에 적 있어?",
        "Push now?",
        "Is he right behind me?",
        "네 앞에 있는 붕대 먹어",
        "우리 옆에 있는 차 타자",
        "나 바로 뒤에 있어",
        "수류탄 피해량 얼마야",
        "바로 뒤에 적 안 보여",
        "Nobody right behind us",
        "No enemies right behind us",
        "I don't see anyone right behind us",
        "바로 뒤에 적 안 붙었어",
        "바로 뒤에 적 아니고 우리 팀이야",
        "우리 팀 한 명 뒤에 있어",
        "Stay right behind me",
        "Our teammate is right behind you",
        "아까 나 살려줬던 애가 지금 내 뒤에 있어",
        "아군이 우리 뒤에 한 명 있어",
        "뒤에 적 붙은 거 아니야",
        "바로 뒤에 적인 줄 알았어",
        "수류탄 들어왔는데 아니야",
    ],
)
def test_질문과_대상_불명과_위험_부정을_경고로_오판하지_않는다(text: str) -> None:
    result = classify_urgency(text, game="pubg", source_lang="en" if text.isascii() else "ko")
    assert result.classification != "URGENT"
    assert result.is_urgent is False


@pytest.mark.parametrize(
    "text",
    [
        "Don't push, grenade incoming!",
        "Oh no, grenade incoming!",
        "총알 없어, 뒤에 적 붙었어",
        "아니야, 바로 뒤에 적 있어",
        "아까 수류탄 던졌던 애가 지금 우리 뒤에 있어",
        "수류탄 없어, 뒤에 적 붙었어",
        "뒤에 적 붙었어, 총알 없어",
        "Don't run, grenade incoming!",
        "No, grenade incoming!",
        "뒤에 적 붙었어, 보여?",
        "Grenade incoming, you see it?",
        "총알 없어, 적 바로 뒤에 있어",
        "Cancel, fall back now!",
        "다음 자기장 멀어, 뒤에 적 붙었어!",
        "We'll loot later, grenade incoming!",
        "아까 걔 또 왔어, 뒤에 적 붙었어!",
        "Nice play last round, grenade incoming!",
        "민수가 기다리라고 했어, 뒤에 적 붙었어!",
        "He said go B, grenade incoming!",
        "Don't, he's right behind you!",
        "Don't, grenade incoming!",
        "수류탄 날아온다 맞으면 죽어!",
        "뒤에 적 붙었어 들어가면 죽어!",
        "Grenade incoming fall back when you can!",
        "Get back now, okay?",
    ],
)
def test_별도_부정절이나_과거_수식어_뒤에_나오는_위험은_유지한다(text: str) -> None:
    result = classify_urgency(text, game="pubg", source_lang="en" if text.isascii() else "ko")
    assert result.classification == "URGENT"
    assert result.is_urgent is True


@pytest.mark.parametrize(
    ("last", "now", "action"),
    [
        ("빨리 도망가!", "방금 지시 취소", "cancel_only"),
        ("어서 들어가!", "방금 지시 취소", "cancel_only"),
        ("Get back now!", "Cancel that", "cancel_only"),
        ("들어가!", "아니! 들어가지 마!", "translate"),
        ("들어가!", "취소! 취소!", "cancel_only"),
        ("Shoot!", "No. Don't shoot.", "translate"),
        ("Don't push!", "No, push!", "translate"),
        ("Shoot!", "Cancel that, push!", "translate"),
        ("Push!", "Cancel that push", "cancel_only"),
        ("Push!", "Cancel my last order push", "cancel_only"),
        ("Push!", "Scratch that push", "cancel_only"),
        ("Push!", "Cancel! Cancel!", "cancel_only"),
        ("들어가", "취소! 취소! 취소!", "cancel_only"),
        ("들어가", "취소해", "cancel_only"),
        ("들어가", "방금 지시 취소해", "cancel_only"),
        ("들어가", "아니야, 들어가지 마", "translate"),
        ("빨리, 도망가!", "방금 지시 취소", "cancel_only"),
        ("Get back, now!", "Cancel that", "cancel_only"),
        ("들어가", "아니, 아니, 들어가지 마!", "translate"),
        ("Shoot!", "No, no, don't shoot", "translate"),
        ("들어가", "취소! 방금 지시 취소!", "cancel_only"),
        ("들어가", "취소해요", "cancel_only"),
        ("빨리! 도망가!", "방금 지시 취소", "cancel_only"),
        ("Get back! Now!", "Cancel that", "cancel_only"),
        ("Push!", "Cancel, push!", "translate"),
    ],
)
def test_명시적인_정정과_단독_철회는_구두점을_고려해_구분한다(
    last: str, now: str, action: str
) -> None:
    result = decide_directive(
        replace(_NOW, text=now),
        Previous(turn=replace(_LAST, text=last), pending=True),
        rules=Rules(game="pubg", source_lang="en" if last.isascii() else "ko"),
    )
    assert result.action == action
    assert result.is_cancel and result.cancel_target_id == _LAST.utterance_id


@pytest.mark.parametrize(
    ("last", "now"),
    [
        ("Shoot!", "Cancel push"),
        ("Don't push!", "No push!"),
        ("Shoot!", "No, push!"),
        ("Shoot!", "Cancel that push"),
        ("Shoot!", "Cancel my last order push"),
        ("Shoot!", "Scratch that push"),
        ("Shoot!", "No, no, don't push"),
        ("Shoot!", "No, no, don't shoot?"),
    ],
)
def test_영어_취소_대상이_다르거나_금지를_재강조한_경우_기존_지시를_남긴다(
    last: str, now: str
) -> None:
    result = decide_directive(
        replace(_NOW, text=now),
        Previous(turn=replace(_LAST, text=last), pending=True),
        rules=Rules(game="pubg", source_lang="en"),
    )
    assert result.action == "translate"
    assert not result.is_cancel and result.cancel_target_id is None


@pytest.mark.parametrize(
    ("current", "rules"),
    [
        (replace(_NOW, text="취소, 뒤로 빠져", sequence=True), _KO),
        (replace(_NOW, text="취소, 뒤로 빠져", speaker_sid=" "), _KO),
        (replace(_NOW, text="취소, 뒤로 빠져"), Rules(game=None, source_lang="unknown")),
        (replace(_NOW, text="취소, 뒤로 빠져"), None),
        (None, _KO),
    ],
)
def test_잘못된_판별_입력은_일반_번역으로_복구한다(
    current: Turn | None, rules: Rules | None
) -> None:
    result = decide_directive(current, Previous(turn=_LAST, pending=True), rules=rules)
    assert result.action == "translate"
    assert not result.is_urgent and not result.is_cancel and result.cancel_target_id is None


@pytest.mark.parametrize(
    "text",
    [
        "수류탄, 피해!",
        "빨리, 도망가!",
        "Get back, now!",
        "수류탄, 수류탄 조심해!",
        "Grenade, grenade, get back!",
        "기절시켰어, 밀어!",
        "5초 남았어, 빨리 해체해!",
        "정면, 바로 앞에 적 붙었어!",
        "Don't shoot, he's our teammate!",
        "Don't shoot, that's my teammate!",
        "측면, 바로 뒤에 적 붙었어!",
        "Don't shoot, she is your teammate!",
        "나 맞고 있어, 빨리 커버해!",
    ],
)
def test_경고_중간의_쉼표가_있어도_없어도_긴급으로_전달한다(text: str) -> None:
    lang = "en" if text.isascii() else "ko"
    for phrase in (text, text.replace(",", "")):
        result = classify_urgency(phrase, game="pubg", source_lang=lang)
        assert result.classification == "URGENT", phrase
        assert result.is_urgent is True


@pytest.mark.parametrize(
    ("last", "now"),
    [
        ("빨리, 도망가?", "방금 지시 취소"),
        ("빨리, 도망가라고 했어", "방금 지시 취소"),
        ("쏴, 들어가!", "방금 지시 취소"),
        ("빨리! 도망가?", "방금 지시 취소"),
        ("쏴. 들어가!", "방금 지시 취소"),
        ("Get back! Now?", "Cancel that"),
        ("Shoot! Push!", "Cancel that"),
    ],
)
def test_구두점이_있어도_확실한_단일_지시만_취소한다(last: str, now: str) -> None:
    prior = Previous(turn=replace(_LAST, text=last), pending=True)
    rules = Rules(game="pubg", source_lang="en" if last.isascii() else "ko")
    result = decide_directive(replace(_NOW, text=now), prior, rules=rules)
    assert result.is_cancel is False and result.cancel_target_id is None


@pytest.mark.parametrize(
    "text",
    [
        "뒤에 적 붙었어, 안 보여?",
        "수류탄 날아온다, 안 보여?",
        "뒤에 적 붙었어! 안 보여!",
        "뒤에 적 붙었어! 아니, 빨리 와!",
        "수류탄 날아온다! 아니, 뒤로 빠져!",
        "당장 멈춰! 우리 팀이야!",
        "Stop now, that's our teammate!",
        "Nice play last round! Right behind you!",
        "If we push we win. Grenade incoming!",
        "I did what you said. Grenade incoming!",
        "애들한테 말했어! 뒤에 적 붙었어!",
    ],
)
def test_독립된_경고는_앞뒤의_보고나_확인_질문이_있어도_살린다(text: str) -> None:
    result = classify_urgency(text, game="pubg", source_lang="en" if text.isascii() else "ko")
    assert result.is_urgent is True


@pytest.mark.parametrize("separator", [",", "!", "."])
@pytest.mark.parametrize(
    ("subject", "position", "urgent"),
    [
        ("He's here", "Right behind you", True),
        ("Enemy here", "right behind you", True),
        ("There he is", "Right behind you", True),
        ("There they are", "right behind us", True),
        ("I'm coming", "right behind you", False),
        ("Stay close", "right behind me", False),
    ],
)
def test_근접_경고와_자기_위치나_추종_지시를_구분한다(
    separator: str, subject: str, position: str, urgent: bool
) -> None:
    phrase = f"{subject}{separator} {position}!"
    result = classify_urgency(phrase, game="pubg", source_lang="en")
    assert result.is_urgent is urgent


@pytest.mark.parametrize(
    ("order", "denied"),
    [
        ("Defuse now!", "Can't defuse. Now rotate!"),
        ("Plant now!", "We can't plant. Now save."),
    ],
)
def test_앞_문장의_불가능한_행동을_뒤_문장의_시간과_합쳐_지시로_오인하지_않는다(
    order: str, denied: str
) -> None:
    assert classify_urgency(order, game="valorant", source_lang="en").is_urgent is True
    assert classify_urgency(denied, game="valorant", source_lang="en").is_urgent is False


@pytest.mark.parametrize("separator", [",", ".", "!"])
@pytest.mark.parametrize(
    ("before", "after", "urgent"),
    [
        ("If we push we're dead", "Grenade incoming!", True),
        ("If we stay here we'll die", "Grenade incoming!", True),
        ("If we push we win", "Grenade incoming!", True),
        ("If I tell you to run", "run now!", False),
        ("If they see you push", "get back now!", False),
        ("If they push", "get back now!", False),
    ],
)
def test_조건절의_목적어와_주절의_주어를_구별한다(
    separator: str, before: str, after: str, urgent: bool
) -> None:
    text = f"{before}{separator} {after}"
    assert classify_urgency(text, game="pubg", source_lang="en").is_urgent is urgent


@pytest.mark.parametrize("separator", ["!", ","])
@pytest.mark.parametrize(
    ("before", "after", "urgent"),
    [
        ("I'm here", "Right behind me!", True),
        ("We're here", "Right behind us!", True),
        ("I'm here", "Right behind you!", False),
        ("We're here", "Right behind you!", False),
        ("They killed our teammate", "Right behind you!", True),
        ("Our teammate is here", "Right behind you!", False),
    ],
)
def test_화자_자신의_뒤나_아군이_공격당한_뒤의_경고를_아군_위치와_구분한다(
    separator: str, before: str, after: str, urgent: bool
) -> None:
    text = f"{before}{separator} {after}"
    assert classify_urgency(text, game="pubg", source_lang="en").is_urgent is urgent


@pytest.mark.parametrize("separator", [". ", "! ", ", "])
@pytest.mark.parametrize(
    ("before", "after"),
    [
        ("We didn't plant", "Now save."),
        ("I couldn't defuse", "Now rotate!"),
    ],
)
def test_과거_부정과_뒤이은_전술_지시를_즉시_설치나_해체로_합치지_않는다(
    separator: str, before: str, after: str
) -> None:
    text = before + separator + after
    assert classify_urgency(text, game="valorant", source_lang="en").is_urgent is False


@pytest.mark.parametrize(
    "text",
    ["Defuse now!", "Defuse. Now!", "Plant! Now!", "Defuse now please!", "Plant now quickly!"],
)
def test_실제로_즉시_설치나_해체를_지시하면_긴급하다(text: str) -> None:
    assert classify_urgency(text, game="valorant", source_lang="en").is_urgent is True


@pytest.mark.parametrize(
    "text",
    [
        "If you see he's low, push now!",
        "If you see he is low, push now!",
        "If you hear they're coming, run now!",
        "If you hear they are coming, run now!",
    ],
)
def test_조건절_안의_축약형을_독립된_주절로_보지_않는다(text: str) -> None:
    assert classify_urgency(text, game="pubg", source_lang="en").is_urgent is False


@pytest.mark.parametrize("separator", [",", ".", "!"])
@pytest.mark.parametrize(
    ("order", "timing"),
    [
        ("Defuse", "Now please!"),
        ("Plant", "Now quickly!"),
        ("Defuse", "Now now now!"),
    ],
)
def test_즉시_설치나_해체를_강조할_때_구두점이_끼어도_긴급하다(
    separator: str, order: str, timing: str
) -> None:
    text = f"{order}{separator} {timing}"
    assert classify_urgency(text, game="valorant", source_lang="en").is_urgent is True
