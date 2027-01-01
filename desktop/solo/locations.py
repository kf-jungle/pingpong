"""양과 위치가 명시된 현재 상황과 건물 이동 지시를 한국어로 옮긴다."""

import re

# 짧은 실시간 보고에서 과거형을 만들거나 인원과 차량 단위를 바꾸지 않는다.
_COUNTS = {
    item: n
    for n, names in enumerate(
        (("one", "一"), ("two", "二", "两"), ("three", "三"), ("four", "四")), 1
    )
    for item in (*names, str(n))
}
_ENTITIES = {
    name: (label, unit)
    for label, unit, names in (
        ("차", "대", ("car", "cars", "车", "汽车")),
        ("차량", "대", ("vehicle", "vehicles", "车辆")),
        ("적", "명", ("enemy", "enemies", "敌人")),
        ("사람", "명", ("person", "people", "someone", "人")),
        ("남자", "명", ("man", "men", "男人")),
    )
    for name in names
}
_SPOTS = {
    phrase: location
    for location, phrases in (
        ("왼쪽", ("on the left", "on our left", "左边", "左侧")),
        ("오른쪽", ("on the right", "on our right", "右边", "右侧")),
        ("앞", ("ahead", "in front of us", "前面", "前方", "我们前面")),
        ("뒤", ("behind us", "后面", "后方", "我们后面")),
        ("안", ("inside", "里面")),
        ("밖", ("outside", "外面")),
        ("다리 위", ("on the bridge", "桥上")),
        ("다리 아래", ("under the bridge", "桥下")),
        ("차고 안", ("inside the garage", "in the garage", "车库里")),
        ("건물 안", ("in the building", "inside the building", "楼里")),
        ("집 안", ("in the house", "inside the house", "房子里")),
        ("아래층", ("downstairs", "楼下")),
        ("위층", ("upstairs", "楼上")),
    )
    for phrase in phrases
}


def report(line: str, language: str) -> str | None:
    if language == "en":
        match = re.fullmatch(
            r"(?:(?:there's|there is|there are) )?(?:(a|an|the|one|two|three|four|[1-4]) )?"
            r"([a-z]+)(?: is| are)? (.+)",
            line,
        )
        if not match:
            return None
        count, item, spot = match.groups()
        if count in ("a", "an"):
            count = "one"
    else:
        match = re.fullmatch(r"(.+?)有([一二两三四1-4]?)([个名辆]?)(.+)", line)
        if not match:
            return None
        spot, count, classifier, item = match.groups()
        if classifier and not count:
            count = "一"
    side = ""
    if language == "zh" and spot.startswith(("左边的", "右边的")):
        side, spot = _SPOTS[spot[:2]] + " ", spot[3:]
    if language == "en" and spot.endswith((" on the left", " on the right")):
        spot, direction = spot.rsplit(" on the ", 1)
        side = _SPOTS["on the " + direction] + " "
    if spot not in _SPOTS or item not in _ENTITIES:
        return None
    name, unit = _ENTITIES[item]
    number = _COUNTS.get(count)
    subject = name + (f" {number}{unit}" if number else "")
    particle = "이" if (ord(subject[-1]) - 0xAC00) % 28 else "가"
    return f"{side}{_SPOTS[spot]}에 {subject}{particle} 있어요"


_BUILDINGS = {
    "house": "집",
    "building": "건물",
    "warehouse": "창고",
    "garage": "차고",
    "房子": "집",
    "楼": "건물",
    "仓库": "창고",
    "车库": "차고",
}
_COLORS = {
    "blue": "파란",
    "red": "빨간",
    "green": "초록색",
    "white": "흰",
    "yellow": "노란",
    "蓝": "파란",
    "红": "빨간",
    "绿": "초록색",
    "白": "흰",
    "黄": "노란",
}


def movement(line: str, language: str) -> str | None:
    if language == "en":
        match = re.fullmatch(
            r"(don't |do not |never )?(run|move|go) (to|into|inside) "
            r"(?:(the|this|that) )?(?:([a-z]+) )?([a-z]+)",
            line,
        )
    else:
        match = re.fullmatch(
            r"请?(别|不要|不许)?(跑|走)?(到|进|去)([这那])?(?:栋|座|个)?"
            r"(?:([蓝红绿白黄])色?的?)?(房子|楼|仓库|车库)(里)?",
            line,
        )
    if not match:
        return None
    neg, action, preposition, article, color, destination = match.groups()[:6]
    if destination not in _BUILDINGS or (color and color not in _COLORS):
        return None
    prefix = {"this": "이 ", "that": "그 ", "这": "이 ", "那": "그 "}.get(article, "")
    spot = prefix + (_COLORS[color] + " " if color else "") + _BUILDINGS[destination]
    inside = preposition in ("into", "inside", "进") or line.endswith("里")
    running = action in ("run", "跑")
    if inside and not running:
        stem = spot + "에 들어가"
    else:
        if inside:
            spot += " 안"
        particle = "으로" if (ord(spot[-1]) - 0xAC00) % 28 not in (0, 8) else "로"
        stem = spot + particle + (" 뛰어가" if running else " 이동하")
    return stem + ("지 마세요" if neg else "세요")
