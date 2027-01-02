"""A1의 문맥 규칙. 일치한 글자나 원문은 판별 결과에 포함하지 않는다."""

import re
import unicodedata
from collections.abc import Iterator
from dataclasses import dataclass
from typing import Literal


@dataclass(frozen=True)
class Urgency:
    classification: Literal["URGENT", "NORMAL", "UNCERTAIN"]
    rule_id: str
    reason_code: str

    @property
    def is_urgent(self) -> bool:
        return self.classification == "URGENT"


_DANGER = Urgency("URGENT", "U01", "INCOMING_DANGER")
_ACTION = Urgency("URGENT", "U02", "IMMEDIATE_ACTION")
_REPEAT = Urgency("URGENT", "U03", "REPEATED_WARNING")
_CLOSE = Urgency("URGENT", "U04", "CLOSE_THREAT")
_SUPPORT = Urgency("URGENT", "U05", "COMBAT_SUPPORT")
_TIME = Urgency("URGENT", "U06", "TIME_CRITICAL")
_ITEMS = Urgency("NORMAL", "N01", "INVENTORY")
_PAST = Urgency("NORMAL", "N02", "PAST_EVENT")
_PLAN = Urgency("NORMAL", "N03", "PLAN_OR_CONDITION")
_SOCIAL = Urgency("NORMAL", "N04", "SOCIAL")
_POSITION = Urgency("UNCERTAIN", "C01", "ENEMY_POSITION_REPORT")
_RISK = Urgency("UNCERTAIN", "C02", "RISK_MENTION")
_REPORT = Urgency("UNCERTAIN", "C03", "TACTICAL_REPORT")
_COMMAND = Urgency("UNCERTAIN", "C04", "AMBIGUOUS_COMMAND")
_NO_MATCH = Urgency("NORMAL", "NO_MATCH", "NO_RULE_MATCHED")


def normalize(text: str) -> str:
    value = unicodedata.normalize("NFKC", text).casefold().replace("’", "'")
    return " ".join(re.sub(r"[^\w'!?.,]+", " ", value).split())


_KO_PLAN = re.compile(
    r"다음판|다음라운드|만약|으면|오면|들어가면|들리면|다면|다음자기장|(?<![정측후전양화])면$"
)
_EN_PLAN = re.compile(r"\b(?:if|when|next (?:round|game)|later|would)\b")
_KO_QUOTE = re.compile(r"라고했|다고했|말했|얘기했")
_EN_QUOTE = re.compile(r"\b(?:said|told me)\b")
_KO_TIME = re.compile(r"아까|어제|저번|전판|지난판|방금판")
_EN_TIME = re.compile(r"\b(?:earlier|yesterday|last (?:round|game))\b")
_KO_PAST = re.compile(r"했었|했잖|하더라|왔었|있었|죽었잖")
_EN_PAST = re.compile(r"\b(?:used to|was|were|had)\b")
_EN_FRIEND = (
    r"(?:(?:that|it|he|she)(?:'s| is) )?"
    r"(?:(?:our|your|my|a) )?(?:teammate|friendly|our team)"
)


def _korean(s: str, game: str) -> Urgency:
    if _KO_TIME.search(s) or _KO_PAST.search(s) or _KO_QUOTE.search(s):
        return _PAST
    if _KO_PLAN.search(s):
        return _PLAN
    # 부정한 위치만 지운다. "뒤에 적 없어 앞에 적 붙었어"의 두 번째 경고는 살린다.
    s, denied = re.subn(
        r"(?:뒤|앞|옆|발밑)에?(?:적|한명|1명|수류탄)?(?:이|은|는|가)?"
        r"(?:안보|안붙|없|붙지않|있지않|(?:붙은|있는|붙었는데|있는데)?(?:거|게|건)?아(?:냐|니|닌)|인줄알았)",
        "_",
        s,
    )
    if re.search(
        r"(?:수류탄|폭탄|폭)(?:이|가)?(?:날아온다|날아와|들어왔|들어온다)"
        r"(?!(?:는|다는|는데|다고|던)?(?:말|게|거|건)?아(?:니|냐|닌)|는줄알았)"
        r"|발밑에?수류탄|수류탄(?:이|가)?발밑",
        s,
    ):
        return _DANGER
    if re.search(
        r"(수류탄|폭탄|뒤에|앞에|피해|엎드려|빠져|도망가)\1"
        r"(?!(?:이|은|는|가)?(?:없|아니|아냐|안보|하지마|지마))",
        s,
    ):
        return _REPEAT
    location = re.sub(
        r"(?:우리팀|팀원|아군|같은팀)(?:이|은|는)?"
        r"(?:(?:(?:바로|우리|내|네|너)?(?:뒤|앞|옆)에?)?(?:한명|1명)(?!붙))?",
        "_",
        s,
    )
    if re.search(
        r"(?:바로|우리|내|네|너)(?:뒤|앞|옆|코앞)에?(?:적|한명|1명)"
        r"|(?:뒤|앞|옆)에?(?:적이?|한명|1명)붙"
        r"|(?:^|지금|없어|아니야)(?:적이?|한명|1명)(?:바로|우리|내|네|너)?(?:뒤|앞|옆)에?(?:붙|있)",
        location,
    ):
        return _CLOSE
    if re.search(
        r"(?:지금|당장|빨리|바로|어서)(?:뒤로)?(?:빠져|엎드려|피해|도망가|밀어|쏴|들어가|진입해|멈춰)(?:요|라)?$"
        r"|(?:수류탄|폭탄)(?:피해|도망가)(?:빨리|요|라)?$|취소뒤로빠져$|쏘지마(?:우리팀|아군)(?:이야|이다|이에요)?$",
        s,
    ):
        return _ACTION
    if re.search(
        r"(?:맞고있|교전중|싸우고있).{0,10}(?:커버해|지원해|도와줘)|기절시켰.{0,5}밀어$", s
    ):
        return _SUPPORT
    if re.search(r"\d{1,2}초남.{0,8}(?:해체해|설치해|뛰어|빠져)$", s):
        return _TIME
    if denied:
        return _POSITION
    if location != s and re.search(r"(?:뒤|앞|옆)에?(?:한명|1명)?있", s):
        return _REPORT
    if re.search(
        r"(?:수류탄|총알|탄약|붕대|구상|연막탄|아이템)(?:이|가|은|는|좀|한개|하나|[두세네\d]개)?(?:남았|있|없|줄수있|남는)",
        s,
    ):
        return _ITEMS
    if re.search(
        r"(?:뒤|앞|옆|왼쪽|오른쪽|계단|우리쪽)에?(?:적|한명|[두세네\d]명|하나)|^적(?:이|한명|있어)"
        r"|차(?:량|가|량이|두대)?(?:올라오|접근|온다)|(?:왼|오른)쪽으로(?:간다|뛴다)",
        s,
    ):
        return _POSITION
    if game == "valorant" and re.search(
        r"^[abc](?:사이트|메인)?(?:한|두|세|네|다섯|[1-5]){1,3}명?", s
    ):
        return _POSITION
    if re.search(r"수류탄|폭탄|발소리|^(?:앞|뒤|옆|왼쪽|오른쪽)에?$", s):
        return _RISK
    if re.search(r"기절|개피|피(?:1|일)|한명잡|보는중|각볼|커버할|싸우|들어가도돼", s):
        return _REPORT
    if game == "pubg" and re.search(r"자기장|블루존|보급상자", s):
        return _REPORT
    if game == "valorant" and re.search(r"스파이크|사이트|헤븐|링크", s):
        return _REPORT
    if re.search(
        r"지마|진입해|들어가|쏴|빠져|엎드려|도망가|조심|커버해|취소|올라와|밀어|살려|멈춰|^아니(?:아니)?$",
        s,
    ):
        return _COMMAND
    if re.search(r"잘했|나이스|대박|알겠|오케이|저녁뭐|마이크잘들|우리이번판", s):
        return _SOCIAL
    return _NO_MATCH


def _english(s: str, game: str) -> Urgency:
    # "Oh no"는 뒤에 오는 경고를 부정하지 않는다.
    s = s.removeprefix("oh no ")
    if _EN_TIME.search(s) or _EN_PAST.search(s) or _EN_QUOTE.search(s):
        return _PAST
    if _EN_PLAN.search(s):
        return _PLAN
    if re.fullmatch(rf"(?:don'?t|do not) shoot {_EN_FRIEND}", s):
        return _ACTION
    # 명령의 부정은 그 대상에 한정한다. "don't run grenade incoming" 안의 경고는 남긴다.
    s, denied = re.subn(
        r"\b(?:nobody|no one|no|not|isn'?t|aren'?t|never|don'?t|do not|can'?t|cannot) "
        r"(?:(?:a|an|enemy|enemies|guy|is) )?(?:right behind|on|grenade|nade|incoming|bomb|frag|"
        r"defuse|plant|(?:run|duck|fall back|get back|push|shoot|go in|stop)(?= ))\b",
        "_",
        s,
    )
    if re.search(
        r"\b(?:(?:grenade|nade|frag|bomb) incoming|incoming (?:grenade|nade|frag|bomb)"
        r"|grenade at your feet)\b",
        s,
    ):
        return _DANGER
    if re.search(
        r"\b(grenade|nade|behind|run|fall back|get back|duck) \1\b"
        r"(?! (?:is )?(?:not|isn't|never|gone)\b)",
        s,
    ):
        return _REPEAT
    if re.search(r"\b(?:i'm|i am|we're|we are) right behind you\b", s):
        return _REPORT
    # 단순한 추종 지시와 아군 위치를 제외하도록 경고의 주어를 확인한다.
    if re.search(
        r"^(?:(?:i'm |i am |we're |we are )?(?:taking fire|under fire|getting shot) )?"
        r"(?:(?:there(?:'s|'re| is| are) )?"
        r"(?:(?:an? |the |one |two |\d+ )?(?:enem(?:y|ies)|guys?)|he|she|they|someone|one|two|\d+)"
        r"(?:'s|'re| is| are)? )?right behind (?:you|me|us)\b"
        r"|^(?:an |the )?(?:enemy|guy) (?:is )?on (?:me|you|us)\b",
        s,
    ):
        return _CLOSE
    if re.search(
        r"(?:^|^_ |\bno (?:ammo|grenades?|nades?|bandages) )(?:please )?"
        r"(?:get back|fall back|run|duck|push|shoot|go in|stop) (?:right )?now$",
        s,
    ):
        return _ACTION
    if re.search(r"\b(?:under fire|taking fire|getting shot).{0,15}\b(?:help|cover)\b", s):
        return _SUPPORT
    if re.search(r"\b(?:defuse|plant) now\b|\b(?:defuse|plant).{0,14}\bseconds? left\b", s):
        if not re.search(r"\b(?:didn'?t|couldn'?t|did not|could not) (?:plant|defuse)\b", s):
            return _TIME
    if denied:
        return _COMMAND
    if re.search(
        r"\b(?:have|got|need|give me|any) (?:\w+ ){0,2}(?:grenades?|nades?|ammo|bandages?)\b", s
    ):
        return _ITEMS
    if re.search(
        r"\b(?:enemy|enemies|one more|running (?:right|left)|(?:guy|one) (?:on|at|behind))\b", s
    ):
        return _POSITION
    if game == "valorant" and re.search(
        r"\b(?:one|two|three|four|five|[1-5]) (?:on |at )?[abc]\b", s
    ):
        return _POSITION
    if (
        re.search(r"\b(?:grenades?|nades?|bomb|footsteps?|behind|left|right)\b", s)
        and "holding" not in s
    ):
        return _RISK
    if re.search(r"\b(?:holding|watching|hp|knocked|fighting|smoke|covering|pushing|downed)\b", s):
        return _REPORT
    if game == "valorant" and re.search(r"\b(?:spike|heaven|site|defuse|plant)\b", s):
        return _REPORT
    if game == "pubg" and re.search(r"\b(?:blue zone|airdrop|circle)\b", s):
        return _REPORT
    if re.search(
        r"\b(?:don'?t|do not|go in|shoot|push|fall back|cancel|stop|run|watch out|help)\b", s
    ):
        return _COMMAND
    if re.search(r"\b(?:nice|good job|well played|thanks|okay|roger|gg)\b", s):
        return _SOCIAL
    return _NO_MATCH


def _depends_on_previous(before: str, after: str, ko: bool) -> bool:
    # 앞 절이 시간 부사구·인용 표지·조건절일 때만 묶는다. 완결된 과거 보고와 새 경고는 분리한다.
    if ko:
        return bool(
            re.search(r"(?<![정측후전양화])면$|^(?:만약|다음판에?|다음라운드에?)$", before)
            or re.fullmatch(
                r"(?:(?:내가|네가|그가|그녀가|걔가)|[가-힣]{1,5}[이가])?(?:말했|얘기했)(?:잖아|지|어)",
                before,
            )
            or (
                _KO_TIME.search(before)
                and not re.search(r"지금|당장", after)
                and (
                    re.fullmatch(
                        r"(?:아까|어제|저번|전판|지난판|방금판)(?:판|라운드)?(?:에|에는|은|는)?",
                        before,
                    )
                    or re.search(r"(?:아서|어서|와서|라서|때문에)$", after)
                )
            )
        )
    if after.startswith("right behind "):
        # 본인 위치는 상대 뒤에 있다는 보고다. 내 뒤에 있다는 경고와 구분한다.
        if after.startswith("right behind you") and re.fullmatch(
            r"(?:i'm|i am|we're|we are)(?: (?:right )?"
            r"(?:here|there|coming|following|close|nearby|on my way))?",
            before,
        ):
            return True
        # 아군이 앞 문장의 목적어라면 뒤에 있는 사람이 아군이라고 볼 근거가 없다.
        if re.fullmatch(
            rf"(?:{_EN_FRIEND}|(?:the |our |my |your |two )?teammates?)"
            r"(?: (?:is|are|here|coming|close)){0,2}"
            r"|(?:stay|get|stand|follow)(?: close| here| me| us)?",
            before,
        ) or re.search(r"\b(?:not|isn't|aren't|nobody|no one|was|were)$", before):
            return True
    if re.match(r"^(?:if|when)\b", before):
        # 축약된 조동사도 주절의 단서다. 지각·지시 동사 뒤의 'you'는 목적어일 수 있다.
        words = before.split()
        for i in range(3, len(words) - 1):
            subject = words[i].partition("'")[0]
            if subject not in {"i", "you", "we", "he", "she", "it", "they"}:
                continue
            if words[i + 1] == "to" or re.fullmatch(
                r"tells?|told|sees?|saw|hears?|heard|watch(?:es)?|asks?", words[i - 1]
            ):
                continue
            return False
        return True
    return bool(
        re.fullmatch(r"(?:\w+ )?(?:said|told me)", before)
        or (
            _EN_TIME.search(before)
            and not re.search(r"\bnow\b", after)
            and (
                _EN_TIME.fullmatch(before)
                or re.search(r"\b(?:died|lost|was|were|had)\b", after)
                or (after.startswith("right behind ") and re.match(r"^(?:i|we)\b", before))
            )
        )
    )


def _qualifies_previous(
    result: Urgency, before: str, after: str, ko: bool, question: bool, last: bool
) -> bool:
    # 뒤에서 확인된 아군은 위치 경고만 한정한다. 멈추거나 피하라는 행동 지시는 유지한다.
    if ko:
        if result is _CLOSE:
            if re.fullmatch(r"(?:우리팀|팀원|아군|같은팀)(?:이야|이다|이네|이에요)?", after):
                return True
            if not question and re.search(r"(?:적|한명|1명)(?:이|은|는)?$", before):
                if re.fullmatch(r"(?:없어|없다|안보여)(?:요)?", after):
                    return True
        return bool(
            re.match(r"^(?:라고했|다고했|라고말했|다고말했)", after)
            or re.fullmatch(r"(?:아니(?:야|네|다)|아냐|착각이야)(?:요)?", after)
            or (last and after == "아니")
            or (question and re.match(r"^(?:말아|아니면|말까|기다려|기다릴까)", after))
        )
    return bool(
        re.fullmatch(r"(?:he|she|they|i|you|we) said", after)
        or (result is _CLOSE and re.fullmatch(rf"(?:{_EN_FRIEND}|no one|nobody)", after))
        or re.fullmatch(r"not really|never mind", after)
        or (question and re.match(r"^(?:or\b|yes or no\b|wait\b|hold\b)", after))
    )


def _clause_result(value: str, game: str, ko: bool) -> Urgency:
    if not ko:
        return _english(value, game)
    result = _korean(value, game)
    if (
        result is _PAST
        and not _KO_QUOTE.search(value)
        and (present := re.search("지금|당장", value))
    ):
        tail = value[present.start() :]
        # 과거에 언급한 적이 현재 가까이 있다는 보고는 새 경고다.
        if re.search(
            r"(?:적|상대|(?:쐈|쏘|공격했|던졌|때렸)(?:던|는)(?:애|사람|놈))(?:이|가)$",
            value[: present.start()],
        ):
            tail = re.sub(r"^(?:지금|당장)", "적이", tail)
        current = _korean(tail, game)
        if current is not _NO_MATCH:
            return current
    return result


def _clause_results(text: str, game: str, ko: bool) -> Iterator[Urgency]:
    # STT가 짧은 휴지를 쉼표·느낌표·마침표 중 어느 것으로 적어도 범위는 유지한다.
    if ko:
        text = text.replace(" ", "")
    parts = [
        (p.strip(), "?" in m) for p, m in re.findall(r"([^.!?,]+)([.!?,]*)", text) if p.strip()
    ]
    previous = ""
    for i, (part, question) in enumerate(parts):
        if previous and _depends_on_previous(previous, part, ko):
            previous = ""
            continue
        # 독립된 절과 인접한 두 조각을 함께 검사하되 부정되거나 질문인 절은 다시 합치지 않는다.
        candidates = [part]
        if previous and not question:
            candidates.append(previous + ("" if ko else " ") + part)
        previous = "" if question else part
        for value in candidates:
            result = _clause_result(value, game, ko)
            if result.is_urgent and (
                question
                or (
                    i + 1 < len(parts)
                    and _qualifies_previous(
                        result, value, parts[i + 1][0], ko, parts[i + 1][1], i + 2 == len(parts)
                    )
                )
            ):
                yield _COMMAND
                previous = ""
                break
            yield result


def classify_urgency(text: str, *, game: str | None, source_lang: str) -> Urgency:
    """여러 절 중 긴급, 전술적 모호함, 명시적 일반, 미일치 순으로 선택한다."""
    if source_lang not in ("ko", "en") or not isinstance(text, str):
        return _NO_MATCH
    game = game.casefold() if isinstance(game, str) else ""
    normalized = normalize(text)
    if source_lang == "ko":
        # 문장부호가 빠진 경우에도 완결된 경고 뒤에 붙는 조건은 별도로 처리한다.
        normalized = re.sub(
            r"(날아온다|들어온다|붙었어|붙었다|들어왔어) +(?=[가-힣]+면\b)",
            r"\1. ",
            normalized,
        )
        # 아군 경고 한 문장이 두 부분으로 인식되기도 한다.
        normalized = re.sub(r"(쏘지 *마)[!.,]+ *(?=우리 *팀|아군)", r"\1 ", normalized)
        normalized = re.sub(r"(취소)[!.,]+ *(?=뒤로 *빠져)", r"\1 ", normalized)
        if re.fullmatch(
            r"(뒤에|앞에|수류탄|폭탄|피해|엎드려|빠져|도망가)(?:[ !.,]+\1)+[ !.,]*", normalized
        ):
            return _REPEAT
        # 조건절 '만약 지금 …'의 중간에서 자르면 조건이 실제 지시로 바뀐다.
        separator = r"그런데|근데"
    else:
        # 명령의 부정만 연결한다. 독립된 다음 경고에는 영향을 주지 않는다.
        normalized = re.sub(
            r"\b(don'?t|do not|never|not|isn'?t|aren'?t|can'?t|cannot) *[!.,]+ *"
            r"(?=(?:shoot|run|duck|fall back|get back|push|go in|defuse|plant|stop"
            r"|right behind)\b)",
            r"\1 ",
            normalized,
        )
        normalized = re.sub(
            r"(\bincoming|\bright behind (?:me|us|you)) +(?=\w+ (?:\w+ ){0,3}(?:if|when)\b)",
            r"\1. ",
            normalized,
        )
        normalized = re.sub(
            r"\b((?:don'?t|do not) shoot)[!.,]+ *"
            rf"(?={_EN_FRIEND}\b)",
            r"\1 ",
            normalized,
        )
        if re.fullmatch(
            r"(grenade|nade|behind|run|fall back|get back|duck)(?:[ !.,]+\1)+[ !.,]*", normalized
        ):
            return _REPEAT
        separator = r"\bbut\b"
    best = _NO_MATCH
    for result in _clause_results(re.sub(separator, ".", normalized), game, source_lang == "ko"):
        if result.is_urgent:
            return result
        if best is _NO_MATCH or (
            best.classification == "NORMAL" and result.classification == "UNCERTAIN"
        ):
            best = result
    return best
