import pytest

from commands import clean, consistent, korean_callout, usable


@pytest.mark.parametrize(
    ("source", "text", "answer"),
    [
        ("en", "Please move to the right.", "오른쪽으로 이동하세요"),
        ("en", "Don't shoot left!", "왼쪽으로 쏘지 마세요"),
        ("en", "Don't open the door.", "문을 열지 마세요"),
        ("en", "Get out of our truck.", "차에서 내리세요"),
        ("en", "Don't get in the car.", "차에 타지 마세요"),
        ("en", "One player left.", "1명 남았어요"),
        ("en", "Stay close to us.", "우리 옆에 계세요"),
        ("en", "I need a rifle.", "소총 필요해요"),
        ("zh", "留在我旁边", "제 옆에 계세요"),
        ("en", "Two players left.", "2명 남았어요"),
        ("en", "Hold your fire.", "사격 중지"),
        ("en", "I need a first aid kit!", "구급상자 필요해요"),
        ("en", "Do you have a scope?", "조준경 있으세요?"),
        ("en", "I don't have any grenades.", "수류탄이 없어요"),
        ("en", "No ammo left.", "탄약이 없어요"),
        ("en", "Use a smoke grenade.", "연막탄 쓰세요"),
        ("zh", "快来救我。", "빨리 저 좀 살려 주세요"),
        ("zh", "来救我。", "저 좀 살려 주세요"),
        ("en", "Quickly, close the door.", "빨리 문을 닫으세요"),
        ("en", "Get out of the car now.", "빨리 차에서 내리세요"),
        ("en", "Someone in the garage on the right.", "오른쪽 차고 안에 사람이 있어요"),
        ("zh", "左边的房子里有三个人。", "왼쪽 집 안에 사람 3명이 있어요"),
        ("zh", "往左走！", "왼쪽으로 이동하세요"),
        ("zh", "不要往右冲", "오른쪽으로 돌격하지 마세요"),
        ("zh", "我没有绷带", "붕대가 없어요"),
        ("zh", "敌人在楼上", "위층에 적이 있어요"),
        ("zh", "扔手雷", "수류탄 던지세요"),
        ("zh", "别下车。", "차에서 내리지 마세요"),
        ("zh", "不要上车。", "차에 타지 마세요"),
        ("zh", "只剩两个人了", "2명 남았어요"),
        ("en", "Three enemies in the building.", "건물 안에 적 3명이 있어요"),
        ("en", "There are four vehicles under the bridge.", "다리 아래에 차량 4대가 있어요"),
        ("en", "A car is on the right.", "오른쪽에 차 1대가 있어요"),
        ("en", "Run into that white garage.", "그 흰 차고 안으로 뛰어가세요"),
        ("en", "Do not move to the red warehouse.", "빨간 창고로 이동하지 마세요"),
        ("zh", "楼上有三个人。", "위층에 사람 3명이 있어요"),
        ("zh", "我们后面有敌人。", "뒤에 적이 있어요"),
        ("zh", "右边有人。", "오른쪽에 사람이 있어요"),
        ("zh", "前面有两辆车。", "앞에 차 2대가 있어요"),
        ("zh", "快跑到这座白色的仓库里。", "빨리 이 흰 창고 안으로 뛰어가세요"),
        ("zh", "别进那栋红楼。", "그 빨간 건물에 들어가지 마세요"),
        ("zh", "给我一些绷带。", "붕대 주세요"),
        ("en", "Throw a grenade!", "수류탄 던지세요"),
    ],
)
def test_callout(source: str, text: str, answer: str) -> None:
    """지시의 방향, 부정, 물품과 동작을 보존한다."""
    assert korean_callout(text, source) == answer
    assert consistent(text, answer, source, "ko")


@pytest.mark.parametrize(
    ("source", "text", "wrong"),
    [
        ("en", "Don't shoot!", "쏘세요"),
        ("en", "Don't move right.", "왼쪽으로 이동하지 마세요"),
        ("en", "Open the door.", "문을 닫으세요"),
        ("en", "There are enemies on the left and right.", "오른쪽과 왼쪽에 적이 있어요"),
        ("en", "I need ammo.", "탄약이 없어요"),
        ("en", "The enemy is behind us.", "앞에 적이 있어요"),
        ("en", "Someone is outside.", "누군가 안쪽에 있어요"),
        ("zh", "前面有车。", "뒤에 차가 있어요"),
        ("en", "There is a grenade.", "그라나다가 있어요"),
        ("en", "Pick up the smoke grenades.", "수류탄을 주우세요"),
        ("zh", "快把子弹给我", "총을 주세요"),
        ("zh", "左边有急救包", "왼쪽에 방탄복이 있어요"),
        ("zh", "别开枪", "사격하세요"),
        ("zh", "敌人在楼上", "아래층에 적이 있어요"),
        ("zh", "别上车", "차에서 내리지 마세요"),
        ("zh", "撤退", "진입하세요"),
    ],
)
def test_contradiction(source: str, text: str, wrong: str) -> None:
    """일반 번역기가 지시를 뒤집은 경우도 재생을 막는다."""
    assert not consistent(text, wrong, source, "ko")


def test_ambiguous_or_invalid() -> None:
    """문장 일부에만 맞는 규칙을 쓰지 않고 이상 문자열을 거른다."""
    assert korean_callout("Don't shoot until I move left.", "en") is None
    assert korean_callout("I don't need a first aid kit.", "en") is None
    assert korean_callout("别开枪，我在门口。", "zh") is None
    assert korean_callout("There were two cars outside.", "en") is None
    assert korean_callout("The enemy isn't outside.", "en") is None
    assert korean_callout("Move to the house if it is safe.", "en") is None
    assert korean_callout("Shoot?", "en") is None
    assert korean_callout("开枪？", "zh") is None
    assert korean_callout("房子里没有敌人", "zh") is None
    assert korean_callout("왼쪽으로 이동", "ko") is None
    assert not usable("<|Music|>", "en")
    assert not usable("https://example.invalid/", "en")
    assert not usable("go" * 30, "en")
    assert not usable("中文", "en")
    assert not consistent("Yes", "Yes", "en", "ko")
    assert clean("  I’m    here！\n") == "I'm here!"


@pytest.mark.parametrize(
    ("source", "wrong"),
    [
        ("左へ", "오른쪽으로"),
        ("撃つな", "쏘세요"),
        ("右に敵がいる", "적이 있어요"),
        ("前方に敵", "뒤에 적이 있어요"),
        ("中に入って", "밖으로 나가세요"),
        ("車から降りて", "차에 타세요"),
        ("ドアを開けて", "문을 닫으세요"),
        ("下の階にいる", "위층에 있어요"),
        ("撤退しろ", "돌격하세요"),
        ("弾薬が必要です", "구급상자가 필요해요"),
    ],
)
def test_japanese_conflicts(source: str, wrong: str) -> None:
    """일본어 방향·금지·행동이 역전되거나 물품이 사라지면 재생하지 않는다."""
    assert not consistent(source, wrong, "ja", "ko")


def test_japanese_vehicle() -> None:
    """탑승과 하차의 금지 표현을 보존하고 질문을 지시로 바꾸지 않는다."""
    assert korean_callout("後ろに敵が、います。", "ja") == "뒤에 적이 있어요"
    assert korean_callout("車に乗ってください。", "ja") == "차에 타세요"
    assert korean_callout("車から降りるな", "ja") == "차에서 내리지 마세요"
    assert korean_callout("車に乗ってください？", "ja") is None


def test_japanese_condition() -> None:
    """조건을 금지로 오인하거나 실제 금지 지시를 긍정으로 전달하지 않는다."""
    assert consistent("車に乗るなら急いで", "차에 탈 거면 서둘러", "ja", "ko")
    assert not consistent("車に乗るなら急いで", "차에 타지 마세요", "ja", "ko")
    assert consistent("車に乗るな！", "차에 타지 마세요", "ja", "ko")


def test_japanese_prohibition() -> None:
    """도주 금지 명령의 부정이 사라지면 거절한다."""
    assert not consistent("逃げるな", "도망쳐", "ja", "ko")
    assert consistent("逃げるな！", "도망치지 마", "ja", "ko")
