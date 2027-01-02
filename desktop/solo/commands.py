"""일반 번역에서 의미가 자주 바뀌는 짧은 전투 지시만 문장 전체로 판정한다."""

import re
import unicodedata

from locations import movement, report

LANGUAGES = ("en", "zh", "ko")
_SCRIPT = {"ja": r"[ぁ-ヿ一-鿿]", "en": r"[a-zA-Z]", "zh": r"[\u3400-\u9fff]", "ko": r"[가-힣]"}
# 명령 이외의 대화에서 오탐이 생길 수 있으므로 판정 결과로 문장을 뒤집지 않는다.
_SIGNALS = {
    "en": (
        r"(?<!ammo )(?<!bullets )\bleft\b",
        r"\bright\b",
        r"n['’]t\b|\b(?:dont|cant|cannot|never|no|not|without|avoid|stop|cease fire|hold (?:your )?fire|out of (?:am{1,2}o|ammunition|bullets|fuel|gas|grenades))\b",
    ),
    "ja": (
        "左|ひだり",
        "右|みぎ",
        # 「乗るなら」는 조건이고, 종결 조사나 문장 경계 앞의 「乗るな」는 금지다.
        r"ない|なく|なかった|ません|禁止|中止|停止|止まれ|やめて|"
        r"(?:逃げる|撃つ|打つ|行く|動く|入る|出る|乗る|降りる|開ける|閉める|する|進む|下がる|走る|来る)な(?:よ|って)?(?=$|[\s。、,.!?！？」])",
    ),
    "zh": ("左", "右", "不|别|没|禁止|停火|停止|取消|用完"),
    "ko": (
        "왼|좌측|좌회전",
        "오른|우측|우회전",
        r"지\s*(?:마|말|맙)|않|못|없|금지|멈|중지|중단|그만|취소|(?:^|\s)안\s",
    ),
}
_DIRECTIONS = {
    "left": "왼쪽",
    "right": "오른쪽",
    "左": "왼쪽",
    "右": "오른쪽",
    "ahead": "앞",
    "behind": "뒤",
    "前": "앞",
    "后": "뒤",
}


def clean(text: str) -> str:
    text = unicodedata.normalize("NFKC", text).replace("’", "'")
    return " ".join(text.split())


def usable(text: str, language: str) -> bool:
    return (
        0 < len(text) <= 180
        and bool(re.search(_SCRIPT[language], text))
        and not re.search(r"[<>\[\]{}]|https?://|(.{2,10})\1{3}", text, re.I)
    )


def signals(text: str, language: str) -> tuple[bool, ...]:
    if language == "en":
        text = re.sub(
            r"\b(players?|enemies|people|survivors?) left\b", r"\1 remaining", text, flags=re.I
        )
    return tuple(bool(re.search(pattern, text, re.I)) for pattern in _SIGNALS[language])


def consistent(source: str, target: str, src: str, dst: str) -> bool:
    if not usable(source, src) or not usable(target, dst):
        return False
    before, after = signals(source, src), signals(target, dst)
    # 양방향이 같이 나오면 집합만으로는 순서가 뒤집혔는지 알 수 없다.
    if before != after or all(before[:2]) or conflicts(source, target, src, dst):
        return False
    if dst == "ko" and any(
        re.search(original, source, re.I) and not re.search(expected, target)
        for original, expected in _CRITICAL_TERMS
    ):
        return False
    return source.casefold() != target.casefold()


# 다른 지시나 지명으로 바뀐 물품을 원래 뜻이라고 간주하지 않는다.
# 문장 전체 일치가 안 돼도 명시한 물품이 사라지면 무음으로 건너뛴다.
_CRITICAL_TERMS = (
    (r"\b(?:am{1,2}o|ammunition|bullets)\b|子弹|弹药|弾薬|銃弾", "탄약|총알|실탄|탄환"),
    (r"\bgrenades?\b|手雷|手榴弹|手榴弾|グレネード", "수류탄|연막탄|섬광탄|유탄"),
    (r"\bsmoke grenades?\b|烟雾弹|煙幕弾|スモークグレネード", "연막"),
    (r"\bflash(?:bangs?| grenades?)\b|闪光弹|閃光弾", "섬광"),
    (r"\b(?:first[ -]?aid kits?|med[ -]?kits?)\b|急救包|医疗包|救急キット", "구급|응급|의료"),
)


# 두 동작 중 하나를 명시했는데 다른 쪽을 말하면 버린다. 숫자는 거리와 인원이 섞여
# 정확한 호응을 알 수 없어 변환을 추측하지 않는다.
_OPPOSITES = [
    {
        "en": (r"\b(?:ahead|in front|forward)\b", r"\b(?:behind|backwards?)\b"),
        "ja": ("前方|前に|前へ|正面|まえに", "後方|後ろ|うしろ|背後"),
        "zh": ("前面|前方|往前|向前", "后面|后方|往后|向后"),
        "ko": ("앞", "뒤"),
    },
    {
        "en": (r"\b(?:inside|into|enter)\b", r"\b(?:outside|exit|leave)\b"),
        "ja": ("中に|中へ|内側|入って|入れ|入る|入ら", "外に|外へ|外側|出て|出ろ|出る"),
        "zh": ("里面|里边|进去|进屋", "外面|外边|出去|离开"),
        "ko": ("들어|안쪽|내부", "나가|밖|외부"),
    },
    {
        "en": (r"\bget (?:in|into|on)\b", r"\bget (?:out|off)\b"),
        "ja": ("乗って|乗れ|乗る|乗ら", "降りて|降りろ|降りる|降りな"),
        "zh": ("上车", "下车"),
        "ko": (r"차에\s*타|탑승|승차", "내리|내려|하차"),
    },
    {
        "en": (r"\bopen\b", r"\b(?:close|shut)\b"),
        "ja": ("開け|開く", "閉め|閉じ"),
        "zh": ("开门|门打开", "关门|门关"),
        "ko": (r"문을?\s*(?:열|여)", r"문을?\s*닫"),
    },
    {
        "en": (r"\bupstairs\b", r"\bdownstairs\b"),
        "ja": ("上の階|上階", "下の階|下階"),
        "zh": ("楼上", "楼下"),
        "ko": ("위층|윗층", "아래층|밑층"),
    },
    {
        "en": (r"\b(?:push|advance|rush)\b", r"\b(?:retreat|fall back)\b"),
        "ja": ("前進|突撃|突入|攻め|進め|進んで", "後退|撤退|下が|引け"),
        "zh": ("前进|冲锋", "撤退|撤离"),
        "ko": ("진입|전진|돌격", "후퇴|철수"),
    },
]


def conflicts(first: str, second: str, src: str, dst: str) -> bool:
    for pair in _OPPOSITES:
        for side in (0, 1):
            if re.search(pair[src][side], first, re.I) and re.search(
                pair[dst][1 - side], second, re.I
            ):
                return True
    return False


# 같은 물품이 필요·발견·투척 등 여러 문맥에 쓰인다. 어순이 다른 두 언어에서
# 물품과 행동을 모두 알아낸 경우에만 용어집을 적용한다.
_SUPPLIES = {
    r"am{1,2}o|ammunition|bullets|子弹|弹药": "탄약",
    r"(?:first[ -]?aid|medical) kits?|med[ -]?kits?|急救包|医疗包": "구급상자",
    r"bandages?|绷带": "붕대",
    r"smokes?|smoke grenades?|烟雾弹|烟": "연막탄",
    r"(?:frag )?grenades?|手雷|手榴弹": "수류탄",
    r"flash(?:bangs?| grenades?)?|闪光弹": "섬광탄",
    r"scopes?|瞄准镜|倍镜": "조준경",
    r"(?:a )?helmet|头盔": "헬멧",
    r"armor|armour|vest|防弹衣": "방탄복",
    r"rifles?|步枪": "소총",
    r"sniper rifles?|狙击枪": "저격소총",
    r"pistols?|handguns?|手枪": "권총",
    r"shotguns?|霰弹枪": "산탄총",
}


def supplies(line: str) -> str | None:
    match = re.fullmatch(
        r"(?:i need |we need |need |give me |drop |throw |use |do you have |i have |i've got |"
        r"(?:i|we) (?:don't|do not) have |(?:我|我们)?没有|"
        r"(?:我|我们)?需要|给我|扔|丢|用|你有|我有)(?:an? |some |any |一[个颗些]|点|一点)?(.+?)(?:吗)?",
        line,
    )
    if not match:
        return None
    name = next(
        (label for pattern, label in _SUPPLIES.items() if re.fullmatch(pattern, match[1])), None
    )
    if not name:
        return None
    if "没有" in line or "n't have" in line or "not have" in line:
        return name + ("이" if (ord(name[-1]) - 0xAC00) % 28 else "가") + " 없어요"
    if line.startswith(("do you", "你有")):
        return f"{name} 있으세요?"
    if line.startswith(("i have ", "i've got ", "我有")):
        return f"{name} 있어요"
    if line.startswith(("give ", "drop ", "给我")):
        return f"{name} 주세요"
    if line.startswith(("throw ", "扔", "丢")):
        return f"{name} 던지세요"
    if line.startswith(("use ", "用")):
        return f"{name} 쓰세요"
    return f"{name} 필요해요"


def korean_callout(text: str, src: str) -> str | None:
    line = clean(text).lower().strip(" .!?。！？,，")
    if clean(text).endswith("?") and not line.startswith(("do you have ", "你有")):
        # 질문에 명령형을 강제하지 않는다.
        return None
    if src == "ja":
        # 일본어는 문장 끝에서 명령과 금지를 구별한다. 완전한 지시만 치환한다.
        enemy = re.fullmatch(r"(左|右|前|後ろ)に敵が、?い(?:る|ます)", line)
        if enemy:
            direction = "뒤" if enemy[1] == "後ろ" else _DIRECTIONS[enemy[1]]
            return f"{direction}에 적이 있어요"
        for pattern, result in (
            ("(?:撃|打)たないで(?:ください)?|(?:撃|打)つな", "쏘지 마세요"),
            ("車に乗って(?:ください)?|車に乗れ", "차에 타세요"),
            ("車に乗らないで(?:ください)?|車に乗るな", "차에 타지 마세요"),
            ("車(?:から|を)降りて(?:ください)?|車から降りろ", "차에서 내리세요"),
            ("車(?:から|を)降りないで(?:ください)?|車から降りるな", "차에서 내리지 마세요"),
        ):
            if re.fullmatch(pattern, line):
                return result
        return None
    if src == "en":
        line = re.sub(r"^(?:please|guys|team)[, ]+", "", line)
        urgent = bool(re.search(r"^quickly[, ]+|[, ]+(?:now|quickly)$", line))
        line = re.sub(r"^quickly[, ]+|[, ]+(?:please|now|quickly)$", "", line)
    elif src == "zh":
        line = line.replace(" ", "")
        urgent = line.startswith("快")
        line = re.sub(r"^快点?[,，]?", "", line)
    else:
        return None
    result = translate_callout(line, src)
    if urgent and result:
        # 발화에 없는 긴급성을 추가하거나 상태 보고를 지시로 바꾸지 않는다.
        return "빨리 " + result if result.endswith("세요") else None
    return result


def translate_callout(line: str, src: str) -> str | None:
    if item := supplies(line):
        return item
    if location := report(line, src) or movement(line, src):
        return location
    if re.fullmatch(r"come (?:over )?here|请?过来(?:一下)?", line):
        return "이쪽으로 오세요"
    if re.fullmatch(r"(?:watch|check) (?:the )?stairs|(?:小心|注意)楼梯", line):
        return "계단을 조심하세요"
    if re.fullmatch(r"(?:cover|protect) (?:me|us)|请?掩护我(?:们)?", line):
        return "엄호해 주세요"
    if re.fullmatch(
        r"(?:come (?:and )?)?(?:revive|save|help) me|请?来?(?:救|扶|拉)我(?:一下)?", line
    ):
        return "저 좀 살려 주세요"
    if re.fullmatch(r"watch (?:our|your) (?:backs?|six)|(?:注意|小心)(?:我们)?后[方面]", line):
        return "뒤를 조심하세요"
    if re.fullmatch(r"stop (?:moving|running)|停止移动|别动|不要动", line):
        return "멈추세요"
    if re.fullmatch(r"wait (?:for me|for us)|等(?:我|我们)(?:一下)?", line):
        return "기다려 주세요"
    if re.fullmatch(r"follow (?:me|us)|跟(?:我|我们)(?:来|走)", line):
        return "따라오세요"
    stay = re.fullmatch(
        r"(?:stay|keep|remain) (?:near|close to|next to|with) (me|us)|"
        r"(?:待|呆|留)在(我|我们)(?:旁边|身边|附近)",
        line,
    )
    if stay:
        who = "제" if (stay[1] or stay[2]) in ("me", "我") else "우리"
        return f"{who} 옆에 계세요"
    if re.fullmatch(r"(?:stay|wait) here|(?:待|呆|留|等)在这里", line):
        return "여기 계세요"
    if re.fullmatch(r"敌人(?:在)?(楼上|楼下)", line):
        return ("위층" if line.endswith("楼上") else "아래층") + "에 적이 있어요"
    vehicle = re.fullmatch(
        r"(don't |do not |never )?"
        r"(get in(?:to)?|get on|get out of|get off)(?: (?:the|our|this|that|a))? (?:car|truck|vehicle)|"
        r"请?(别|不要|不许)?(上车|下车)",
        line,
    )
    if vehicle:
        stem = (
            "차에 타"
            if (vehicle[2] or vehicle[4]) in ("get in", "get into", "get on", "上车")
            else "차에서 내리"
        )
        return stem + ("지 마세요" if vehicle[1] or vehicle[3] else "세요")
    remaining = re.fullmatch(
        r"(?:only )?(one|two|three|four|[1-9]) (?:players?|people|survivors?) left|"
        r"(?:只)?剩(?:下)?([一二两三四1-9])个?人了?",
        line,
    )
    if remaining:
        number = remaining[1] or remaining[2]
        for idx, group in enumerate(
            [("one", "一"), ("two", "二", "两"), ("three", "三"), ("four", "四")], start=1
        ):
            if number in group:
                number = str(idx)
        return f"{number}명 남았어요"
    if src == "en":
        if re.fullmatch(
            r"(?:i[' ]?m |i am |we[' ]?re |we are )?(?:out of|no) (?:am{1,2}o|ammunition|bullets)(?: left)?",
            line,
        ):
            return "탄약이 없어요"
        if re.fullmatch(r"hold (?:your )?fire|stop (?:shooting|firing)|cease fire", line):
            return "사격 중지"
        match = re.fullmatch(
            r"(?:(don't|do not|never) )?(shoot|fire|push|rush|retreat|reload|open the door|close the door|move|go|jump)(?: (?:to |into )?(?:the )?(left|right)(?: (house|building))?)?",
            line,
        )
        verbs = {
            "shoot": "쏘",
            "fire": "쏘",
            "push": "진입하",
            "rush": "돌격하",
            "retreat": "후퇴하",
            "reload": "재장전하",
            "open the door": "문을 열",
            "close the door": "문을 닫",
            "move": "이동하",
            "go": "이동하",
            "jump": "점프하",
        }
        place = re.fullmatch(
            r"(?:(?:there(?:'s| is| are) |we have )?(?:an? )?)(?:enem(?:y|ies)|hostiles?)(?: (?:is|are))?(?: on| to)?(?: our| the)? (left|right|ahead|behind)(?: us)?",
            line,
        )
        target = re.fullmatch(
            r"(?:push|rush) (?:the )?(house|building) on (?:the )?(left|right)", line
        )
        if target:
            return f"{_DIRECTIONS[target[2]]} 건물로 진입하세요"
    else:
        if re.fullmatch(
            r"(?:我|我们)?(?:已经)?(?:没(?:有)?(?:子弹|弹药)|(?:子弹|弹药)(?:没了|用完了))了?", line
        ):
            return "탄약이 없어요"
        match = re.fullmatch(
            r"请?(别|不要|不许|禁止)?(?:往|向)?([左右前后])?[边面侧]?(开枪|开火|射击|冲|撤退|换弹|开门|关门|移动|走|跳)了?",
            line,
        )
        verbs = {
            "开枪": "쏘",
            "开火": "쏘",
            "射击": "쏘",
            "冲": "돌격하",
            "撤退": "후퇴하",
            "换弹": "재장전하",
            "开门": "문을 열",
            "关门": "문을 닫",
            "移动": "이동하",
            "走": "이동하",
            "跳": "점프하",
        }
        place = re.fullmatch(r"(?:我们)?([左右前后])[边面侧方]?(?:有|是)敌人", line)
    if place:
        return _DIRECTIONS[place[1]] + "에 적이 있어요"
    if not match:
        return None
    if src == "en":
        negative, verb, direction, building = match.groups()
    else:
        negative, direction, verb = match.groups()
        building = None
    prefix = ""
    if direction:
        location = _DIRECTIONS[direction] + (" 건물" if building else "")
        prefix = location + ("으로 " if location.endswith(("쪽", "앞")) else "로 ")
    stem = verbs[verb]
    if negative:
        return prefix + stem + "지 마세요"
    return prefix + {"문을 열": "문을 여세요", "문을 닫": "문을 닫으세요"}.get(stem, stem + "세요")
