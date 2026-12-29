"""실제 모델 대신 이 컴퓨터 안에 띄운 작은 서버로 번역 호출을 시험한다."""

import asyncio
import json
import logging
from collections.abc import Awaitable, Callable
from dataclasses import replace

import pytest
from aiohttp import web

from interpretation.config import TranslationConfig
from interpretation.stages.glossary import Term
from interpretation.stages.translation import TranslationRequest, TranslationResult, translate

SMOKE = Term("t_1", "GAME", "연막", "ko", {"en": "smoke"})
AIRDROP = Term("t_2", "GAME", "보급", "ko", {"en": "airdrop"})
REQUEST = TranslationRequest(
    utterance_id="u_9",
    participant_id="p_9",
    source_lang="ko",
    target_lang="en",
    text="거기 들어가지 마",
    game="pubg",
    is_urgent=True,
    is_cancel=False,
)
Reply = Callable[[web.StreamResponse, int], Awaitable[None]]


def chunk(content: str | None = None, finish_reason: str | None = None) -> bytes:
    delta = {} if content is None else {"content": content}
    body = {"choices": [{"index": 0, "delta": delta, "finish_reason": finish_reason}]}
    return f"data: {json.dumps(body, ensure_ascii=False)}\n\n".encode()


def says(*answers: str, finish_reason: str = "stop") -> Reply:
    """부를 때마다 다음 답을 두 글자씩 나눠 보낸다."""

    async def reply(response: web.StreamResponse, turn: int) -> None:
        answer = answers[turn]
        for start in range(0, len(answer), 2):
            await response.write(chunk(answer[start : start + 2]))
        await response.write(chunk(finish_reason=finish_reason))
        await response.write(b"data: [DONE]\n\n")

    return reply


def call(
    reply: Reply,
    request: TranslationRequest = REQUEST,
    *,
    timeout_ms: int = 1000,
    status: int = 200,
) -> tuple[TranslationResult, list[dict]]:
    """번역 결과와 서버가 받은 요청들을 돌려준다."""
    received = []

    async def handler(http_request: web.Request) -> web.StreamResponse:
        received.append(await http_request.json())
        response = web.StreamResponse(status=status, headers={"Content-Type": "text/event-stream"})
        await response.prepare(http_request)
        # 언어가 달라 워커가 먼저 끊으면 쓰기가 실패한다.
        try:
            await reply(response, len(received) - 1)
        except ConnectionError:
            pass
        return response

    async def run() -> TranslationResult:
        app = web.Application()
        app.router.add_post("/v1/chat/completions", handler)
        runner = web.AppRunner(app, shutdown_timeout=0)
        await runner.setup()
        try:
            await web.TCPSite(runner, "127.0.0.1", 0).start()
            url = f"http://127.0.0.1:{runner.addresses[0][1]}/v1"
            config = TranslationConfig(provider="vllm", url=url, timeout_ms=timeout_ms)
            return await translate(request, config=config)
        finally:
            await runner.cleanup()

    return asyncio.run(run()), received


def test_나눠_온_번역을_이어_요청한_발화의_결과로_돌려준다() -> None:
    result, received = call(says("Don't go in there."))

    assert (result.utterance_id, result.participant_id) == ("u_9", "p_9")
    assert (result.target_lang, result.is_urgent, result.is_cancel) == ("en", True, False)
    assert (result.text, result.error_code) == ("Don't go in there.", None)
    assert len(received) == 1


def test_원문과_언어와_모델_설정을_보낸다() -> None:
    _, [body] = call(says("Don't go in there."))

    system, *_, user = body["messages"]
    assert "from Korean to English" in system["content"]
    assert "glossary" not in system["content"]
    assert user == {"role": "user", "content": "거기 들어가지 마"}
    assert (body["model"], body["temperature"], body["stream"], body["max_tokens"]) == (
        "google/gemma-4-E4B-it",
        0,
        True,
        128,
    )


@pytest.mark.parametrize(
    ("source", "target", "asked", "translated"),
    [
        ("en", "ko", "What's your name?", "너 이름이 뭐야?"),
        ("ko", "ja", "너 이름이 뭐야?", "名前は何？"),
        ("zh", "en", "你叫什么名字？", "What's your name?"),
    ],
)
def test_질문에_대답하지_않게_번역한_질문을_먼저_보여_준다(
    source: str, target: str, asked: str, translated: str
) -> None:
    """이 예시가 없으면 "How old are you?"에 "저는 인공지능이라 나이가 없어요"로 대답했다."""
    request = replace(REQUEST, source_lang=source, target_lang=target, text="1")

    _, received = call(says("1"), request)

    system, question, answer, user = received[0]["messages"]
    assert "Never answer them." in system["content"]
    assert question == {"role": "user", "content": asked}
    assert answer == {"role": "assistant", "content": translated}
    assert user == {"role": "user", "content": "1"}


def test_나온_용어는_확정으로_비슷한_말은_힌트로_보낸다() -> None:
    request = replace(REQUEST, text="연막 깔고 복음 먹자", terms=(SMOKE, AIRDROP))

    _, [body] = call(says("Smoke first, then loot the airdrop."), request)

    system = body["messages"][0]["content"]
    assert "- 연막 = smoke" in system
    assert "- 복음 -> maybe 보급 = airdrop" in system
    assert body["messages"][-1]["content"] == "연막 깔고 복음 먹자"


def test_목표_언어_뜻이_없는_용어는_보내지_않는다() -> None:
    request = replace(REQUEST, text="연막 깔아", terms=(replace(SMOKE, translations={}),))

    _, [body] = call(says("Throw smoke."), request)

    assert "연막" not in body["messages"][0]["content"]


CONFIRM = Term("d_1", "MECHANIC", "확킬", "ko", {"en": "confirm the kill"})


def glossary_lines(source: str, target: str, text: str, *terms: Term) -> list[str]:
    """지시문에 확정 용어로 들어간 줄만 돌려준다."""
    request = replace(REQUEST, source_lang=source, target_lang=target, text=text, terms=terms)
    _, [body] = call(says("마무리해" if target == "ko" else "Confirm it."), request)
    system = body["messages"][0]["content"]
    return [line for line in system.splitlines() if line.startswith("- ")]


def test_방에서_고친_번역이_있으면_반대_방향의_기본_번역은_보내지_않는다() -> None:
    # 용어를 찾을 때처럼 대소문자와 띄어쓰기는 구분하지 않는다.
    fixed = Term("t_1", "ROOM", "Confirm  the kill", "en", {"ko": "마무리"})

    assert glossary_lines("en", "ko", "confirm the kill", CONFIRM, fixed) == [
        "- Confirm the kill = 마무리"
    ]
    assert glossary_lines("ko", "en", "확킬해", CONFIRM, fixed) == ["- 확킬 = confirm the kill"]


def test_방에서_양쪽_방향을_고쳤으면_말한_언어로_고친_번역을_쓴다() -> None:
    to_en = Term("t_1", "ROOM", "확킬", "ko", {"en": "finish him"})
    to_ko = Term("t_2", "ROOM", "finish him", "en", {"ko": "마무리"})

    assert glossary_lines("en", "ko", "finish him", to_en, to_ko) == ["- finish him = 마무리"]


def test_고친_번역이_목표_언어가_아니면_기본_번역을_쓴다() -> None:
    to_ja = Term("t_1", "ROOM", "confirm the kill", "en", {"ja": "とどめ"})

    assert glossary_lines("en", "ko", "confirm the kill", CONFIRM, to_ja) == [
        "- confirm the kill = 확킬"
    ]


def test_언어가_다르면_끊고_목표_언어를_지시문에_덧붙여_다시_묻는다() -> None:
    async def reply(response: web.StreamResponse, turn: int) -> None:
        if turn == 0:
            await response.write(chunk("거기 들어가지 마세"))
            # 10글자가 나온 순간 끊지 않으면 여기서 제한 시간을 넘긴다.
            await asyncio.sleep(5)
        else:
            await says("Don't go in there.")(response, 0)

    result, received = call(reply)

    assert (result.text, result.error_code) == ("Don't go in there.", None)
    (system, *rest), (system_again, *rest_again) = (body["messages"] for body in received)
    # 다시 시키는 말이 발화 자리에 있으면 모델이 "다시 번역해 줘"로 번역한다.
    assert rest_again == rest
    assert system_again["content"].startswith(system["content"])
    assert system_again["content"].endswith("Write it in English only.")


def test_두_번_다_언어가_다르면_실패로_알린다() -> None:
    result, received = call(says("들어가지 마", "들어가지 말라고", "Don't go in."))

    assert (result.text, result.error_code) == ("", "TRANSLATION_FAILED")
    assert len(received) == 2


@pytest.mark.parametrize(
    ("target_lang", "answer", "passes"),
    [
        ("ko", "AWM 있어?", True),
        ("ko", "Erangel 가자", True),
        ("ko", "Pochinki 가자", True),
        ("ko", "ㅋㅋㅋ 나이스", True),
        ("ko", "Don't go in there.", False),
        ("ko", "入るな、中に3人いる。", False),
        ("ko", "3!", True),
        ("en", "Go!", True),
        ("en", "Move 하지 마", False),
        ("en", "확킬하지 말고 이동하자", False),
        ("ja", "入るな、中に3人いる。", True),
        ("ja", "Pochinki 行こう", True),
        ("ja", "들어가지 마", False),
        ("zh", "别进去，里面有三个人。", True),
        ("zh", "去 Pochinki 吧", True),
        ("zh", "Go in now", False),
        ("zh", "入るな、中に3人いるよ。", False),
    ],
)
def test_앞_글자로_목표_언어인지_본다(target_lang: str, answer: str, passes: bool) -> None:
    source_lang = "en" if target_lang == "ko" else "ko"
    request = replace(REQUEST, source_lang=source_lang, target_lang=target_lang)

    result, received = call(says(answer, answer), request)

    assert (result.error_code is None, len(received)) == ((True, 1) if passes else (False, 2))


def test_영어로_쓰는_용어만_언어를_볼_때_세지_않는다() -> None:
    awm = Term("t_3", "GAME", "AWM", "en", {"ko": "AWM"})
    knocked = Term("t_4", "MECHANIC", "knocked", "en", {"ko": "기절"})
    request = replace(REQUEST, source_lang="en", target_lang="ko", text="AWM! Knocked!")
    with_terms = replace(request, terms=(awm, knocked))

    # 영어 용어만 있는 답은 용어집에 있을 때만 맞는 번역으로 본다.
    unknown, _ = call(says("AWM!", "AWM!"), request)
    known, _ = call(says("AWM!"), with_terms)
    assert unknown.error_code == "TRANSLATION_FAILED"
    assert (known.text, known.error_code) == ("AWM!", None)

    # 한국어 용어까지 빼면 "AK"만 남아 영어로 답한 것처럼 보인다.
    korean_term, _ = call(says("AK 기절!"), with_terms)
    assert (korean_term.text, korean_term.error_code) == ("AK 기절!", None)

    echoed, _ = call(says("AWM now", "AWM now"), with_terms)
    assert echoed.error_code == "TRANSLATION_FAILED"


def test_재시도까지_합쳐_제한_시간을_넘기면_시간_초과로_알린다() -> None:
    async def slow(response: web.StreamResponse, turn: int) -> None:
        if turn == 1:
            await asyncio.sleep(5)
        await says("들어가지 마", "Don't go in.")(response, turn)

    result, received = call(slow, timeout_ms=600)

    assert (result.text, result.error_code) == ("", "TRANSLATION_TIMEOUT")
    assert len(received) == 2
    assert 550 <= result.duration_ms < 2000


@pytest.mark.parametrize(
    ("answer", "finish_reason"), [("Don't go in", "length"), ("", "stop")], ids=["잘림", "빈_답"]
)
def test_끝까지_오지_않은_번역은_쓰지_않는다(answer: str, finish_reason: str) -> None:
    result, _ = call(says(answer, finish_reason=finish_reason))

    assert (result.text, result.error_code) == ("", "TRANSLATION_FAILED")


@pytest.mark.parametrize(
    "line",
    [
        b'data: {"error": {"message": "x"}}\n\n',
        b"data: {broken\n\n",
        b'data: {"choices": [1]}\n\n',
        b"data: [DONE]\n\n",
    ],
    ids=["서버_오류", "깨진_json", "다른_모양", "바로_끝남"],
)
def test_쓸_수_없는_응답은_실패로_알린다(line: bytes) -> None:
    async def reply(response: web.StreamResponse, _: int) -> None:
        await response.write(line)

    result, received = call(reply)

    assert (result.text, result.error_code) == ("", "TRANSLATION_FAILED")
    assert len(received) == 1


def test_서버_오류는_다시_묻지_않고_실패로_알린다() -> None:
    result, received = call(says("무시할 답"), status=500)

    assert (result.error_code, len(received)) == ("TRANSLATION_FAILED", 1)


def test_원문이_비면_모델을_부르지_않는다() -> None:
    result, received = call(says("무엇을 번역할까요?"), replace(REQUEST, text=" "))

    assert (result.text, result.error_code, received) == ("", None, [])


def test_원문과_번역문은_로그에_남기지_않는다(caplog: pytest.LogCaptureFixture) -> None:
    with caplog.at_level(logging.DEBUG):
        call(says("비밀을 말하지 마세요", "Keep it secret."), replace(REQUEST, text="비밀 이야기"))

    assert "utterance_id=u_9 provider=vllm" in caplog.text
    assert "비밀" not in caplog.text
    assert "secret" not in caplog.text
