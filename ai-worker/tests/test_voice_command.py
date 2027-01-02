"""음성 명령을 대화와 나누는 규칙과, API 서버의 응답마다 통역할지와 무엇을 들려줄지 검증한다."""

import asyncio
import json
import time
from collections.abc import AsyncIterator, Callable
from contextlib import asynccontextmanager
from pathlib import Path
from unittest.mock import AsyncMock, Mock, patch

import aiohttp
import pytest
from aiohttp import web
from aiohttp.test_utils import TestServer

from interpretation import voice_command
from interpretation.room_state import Participant
from interpretation.voice_command import (
    ANSWER_SECONDS,
    CALL_SECONDS,
    Reply,
    Speech,
    Turn,
    VoiceCommands,
    split_answer,
    split_call,
)

CONTRACTS = Path(__file__).resolve().parents[2] / "contracts"
REQUEST = json.loads((CONTRACTS / "internal/voice-command.request.json").read_text("utf-8"))
QUESTION = json.loads((CONTRACTS / "internal/voice-command.response.json").read_text("utf-8"))
ENDED = json.loads((CONTRACTS / "redis/room.agent.pending_ended.json").read_text("utf-8"))["data"]
TOKEN = "a" * 32
ME = Participant("p_1", "ko", "ko", True, False, None, "default_01")
LONG, SHORT = "야야야 뒤에 적 있어!!!", "뒤에 적!"
NOT_FOUND = "명령을 알아듣지 못했어요. 다시 말해 주세요."
EXPIRED = "확인 시간이 지났어요. 다시 불러 주세요."
UNKNOWN = "결과를 확인하지 못했어요. 설정을 확인해 주세요."
FAILED = "명령을 처리하지 못했어요. 잠시 뒤에 다시 시도해 주세요."
DROPPED = "방금 한 말의 첫 문장은 팀에 통역되지 않았어요."


def _answer(state: str, code: str | None = None, reply: str | None = None) -> dict:
    return {
        "command_id": "cmd_1",
        "state": state,
        "code": code,
        "reply": reply and {"text": reply, "lang": "ko"},
    }


class ApiServer:
    """받은 요청을 적고 `reply`로 답한다. 숫자면 그 상태 코드로, `None`이면 연결을 끊는다."""

    def __init__(self) -> None:
        self.requests: list[dict] = []
        self.replies: list[dict | int | str | None] = []
        self.said: list[tuple[str, Reply]] = []
        self.delay_seconds = 0.0

    async def receive(self, request: web.Request) -> web.Response:
        assert request.headers["Authorization"] == "Bearer " + TOKEN
        self.requests.append(await request.json())
        await asyncio.sleep(self.delay_seconds)
        reply = self.replies.pop(0)
        if reply is None:
            assert request.transport
            request.transport.close()
            return web.Response()
        if isinstance(reply, int):
            return web.Response(status=reply)
        text = reply if isinstance(reply, str) else json.dumps(reply)
        return web.Response(text=text, content_type="application/json")

    @property
    def heard(self) -> list[str]:
        assert all(person == ME.participant_id for person, _ in self.said)
        return [reply.text for _, reply in self.said]


@asynccontextmanager
async def _commands() -> AsyncIterator[tuple[VoiceCommands, ApiServer]]:
    api = ApiServer()
    app = web.Application()
    app.router.add_post("/internal/voice-commands", api.receive)
    async with TestServer(app) as server, aiohttp.ClientSession() as session:
        yield (
            VoiceCommands(
                session, str(server.make_url("/")), TOKEN, lambda who, r: api.said.append((who, r))
            ),
            api,
        )


async def _send(
    commands: VoiceCommands,
    speech: Speech,
    turn: Turn | None = None,
    *,
    speaker: Participant = ME,
    here: bool = True,
    late: bool = False,
) -> bool:
    return await commands.send("r_1", "u_1", speaker, speech, turn, lambda: here, lambda: late)


def _turn(command_id: str | None = "cmd_1") -> Turn:
    now = time.monotonic()
    return Turn(command_id, now, now + ANSWER_SECONDS)


def _run(check: Callable) -> None:
    asyncio.run(asyncio.wait_for(check(), 10))


@pytest.mark.parametrize(
    ("text", "lang", "talk", "command"),
    [
        ("핑퐁아, 소희 목소리 낮춰. 아, 죽었다.", "ko", "아, 죽었다.", "소희 목소리 낮춰."),
        ("핑퐁아. 소희 목소리 낮춰.", "ko", "", "소희 목소리 낮춰."),
        ("아 죽었다 핑퐁아 소희 목소리 낮춰", "ko", "아 죽었다", "소희 목소리 낮춰"),
        ("핑퐁아", "ko", "", ""),
        ("핑퐁아!", "ko", "", ""),
        ("핑퐁아, 핑퐁아. 원음 꺼 줘.", "ko", "", "원음 꺼 줘."),
        ("핑 퐁 아 원음 꺼 줘.", "ko", "", "원음 꺼 줘."),
        ("Ping Pong아 원음 꺼 줘.", "ko", "", "원음 꺼 줘."),
        ("핑퐁아 소희 1.5배로 키워... 줘. 가자!", "ko", "가자!", "소희 1.5배로 키워... 줘."),
        ("핑퐁아 소희 낮춰. 가자! 핑퐁아 원음 꺼.", "ko", "가자!", "소희 낮춰. 원음 꺼."),
        ("핑퐁아 D.Va 소리 줄여 줘. 가자!", "ko", "가자!", "D.Va 소리 줄여 줘."),
        ("핑퐁아 소희 낮춰.가자!", "ko", "가자!", "소희 낮춰."),
        # 문장부호가 없으면 어디까지 명령인지 알 수 없어 뒤의 대화도 함께 뺀다.
        ("핑퐁아 소희 목소리 낮춰 아 죽었다", "ko", "", "소희 목소리 낮춰 아 죽었다"),
        ("Hey PingPong, mute Alex. Nice shot!", "en", "Nice shot!", "mute Alex."),
        ("hey, ping-pong mute Alex", "en", "", "mute Alex"),
    ],
)
def test_호출어부터_그_문장의_끝까지만_명령으로_뺀다(
    text: str, lang: str, talk: str, command: str
) -> None:
    assert split_call(text, lang) == Speech(talk, command, called=True)


@pytest.mark.parametrize(
    ("text", "lang"),
    [
        ("핑퐁 치러 가자.", "ko"),
        ("핑퐁 아니야.", "ko"),
        ("핑퐁아니야", "ko"),
        ("탁구핑퐁아", "ko"),
        ("Let's play ping pong.", "en"),
        ("They ping ponged.", "en"),
        ("핑퐁아 원음 꺼 줘.", "en"),
        # 일본어와 중국어는 부르는 말을 아직 정하지 않았다.
        ("핑퐁아 원음 꺼 줘.", "ja"),
        ("", "ko"),
    ],
)
def test_부르는_말이_아니면_대화로_남긴다(text: str, lang: str) -> None:
    assert split_call(text, lang) is None


@pytest.mark.parametrize(
    ("text", "talk", "command"),
    [
        ("응. 뒤에 적!", "뒤에 적!", "응."),
        ("뒤에 적! 왼쪽이야.", "왼쪽이야.", "뒤에 적!"),
        ("알렉스", "", "알렉스"),
        ("はい。行こう！", "行こう！", "はい。"),
    ],
)
def test_답할_차례에는_첫_문장만_답_후보로_본다(text: str, talk: str, command: str) -> None:
    assert split_answer(text) == Speech(talk, command)


def test_요청이_계약_예시와_같고_질문을_받으면_그_ID로_답한다() -> None:
    async def check() -> None:
        async with _commands() as (commands, api):
            api.replies = [QUESTION, _answer("done", reply="소희 소리를 줄였어요.")]
            assert await _send(commands, Speech("", REQUEST["text"], called=True))
            [request] = api.requests
            assert request == REQUEST | {"event_id": request["event_id"]}
            assert api.said == [("p_1", Reply(**QUESTION["reply"]))]

            turn = commands.turn_at("p_1", time.monotonic())
            assert turn and turn.command_id == QUESTION["command_id"]
            assert await _send(commands, Speech("", "소희"), turn)
            assert api.requests[1]["command_id"] == QUESTION["command_id"]
            assert api.requests[1]["event_id"] != request["event_id"]
            assert api.heard[1:] == ["소희 소리를 줄였어요."]

    _run(check)


def test_질문_중에_다시_부르면_앞_질문의_ID를_보내지_않고_그_질문을_잊는다() -> None:
    """ID가 붙으면 서버는 새 명령인지 팀에 한 말인지 구분하지 못한다."""

    async def check() -> None:
        async with _commands() as (commands, api):
            api.replies = [QUESTION, _answer("done")]
            await _send(commands, Speech("", "소리 줄여 줘", called=True))
            turn = commands.turn_at("p_1", time.monotonic())
            await _send(commands, Speech("", "민수 음소거", called=True), turn)
            assert [request["command_id"] for request in api.requests] == [None, None]
            assert commands.turn_at("p_1", time.monotonic()) is None

    _run(check)


@pytest.mark.parametrize("late", [False, True])
def test_되물은_뒤_답이_아니면_통역하고_질문을_계속_기다린다(late: bool) -> None:
    async def check() -> None:
        async with _commands() as (commands, api):
            api.replies = [_answer("clarifying", "COMMAND_NOT_FOUND")]
            assert not await _send(commands, Speech("", SHORT), _turn(), late=late)
            assert not api.said
            assert commands.turn_at("p_1", time.monotonic())

    _run(check)


@pytest.mark.parametrize(
    ("called", "late", "private", "heard"),
    [
        (False, False, False, []),
        # 늦어서 통역하지 못했으면 팀에 전달되지 않은 것을 알려야 다시 말한다.
        (False, True, True, [NOT_FOUND]),
        (True, False, True, [NOT_FOUND]),
    ],
)
def test_새_명령을_알아듣지_못하면_통역하거나_말한_사람에게_알린다(
    called: bool, late: bool, private: bool, heard: list[str]
) -> None:
    """부르기만 한 뒤의 말은 대화일 수 있지만, 호출어가 든 문장은 통역하지 않는다."""

    async def check() -> None:
        async with _commands() as (commands, api):
            api.replies = [_answer("rejected", "COMMAND_NOT_FOUND")]
            turn = None if called else _turn(None)
            assert await _send(commands, Speech("", LONG, called), turn, late=late) is private
            assert api.heard == heard

    _run(check)


@pytest.mark.parametrize(
    ("text", "late", "private", "heard"),
    [
        (LONG, False, False, [FAILED]),
        (LONG, True, False, [FAILED]),
        (SHORT, False, True, [f"{FAILED} {DROPPED}"]),
        (SHORT, True, True, [FAILED]),  # 통역되지 않은 것은 `give_up`이 먼저 알렸다.
    ],
)
def test_되물은_뒤_서버가_오류를_주면_긴_말만_통역한다(
    text: str, late: bool, private: bool, heard: list[str]
) -> None:
    async def check() -> None:
        async with _commands() as (commands, api):
            api.replies = [500]
            assert await _send(commands, Speech("", text), _turn(), late=late) is private
            assert api.heard == heard

    _run(check)


def test_명령이_서버_오류로_실패하면_길어도_통역하지_않는다() -> None:
    async def check() -> None:
        async with _commands() as (commands, api):
            for turn, called in ((None, True), (_turn(None), False), (_turn(), True)):
                api.replies, api.said = [503], []
                assert await _send(commands, Speech("", "알렉스 소리 줄여 줘", called), turn)
                assert api.heard == [FAILED]

    _run(check)


@pytest.mark.parametrize(
    ("text", "talk"),
    [
        (LONG, True),
        ("뒤에 적 있어", True),
        ("Enemy behind you!", True),
        (SHORT, False),
        ("알렉스", False),
        ("3번 님", False),
        ("음 - 응 !", False),  # 부호만 있는 조각은 낱말로 세지 않는다.
    ],
)
def test_판단이_늦으면_되물은_뒤의_말은_길이로_정하고_짧으면_바로_알린다(
    text: str, talk: bool
) -> None:
    async def check() -> None:
        async with _commands() as (commands, api):
            assert commands.give_up(ME, Speech("", text), _turn()) is talk
            assert api.heard == ([] if talk else [DROPPED])

    _run(check)


def test_판단이_늦어도_부르기만_한_뒤의_말은_길이로_정하지_않는다() -> None:
    """“알렉스 소리 줄여 줘” 같은 정상 명령도 세 낱말을 넘는다."""

    async def check() -> None:
        async with _commands() as (commands, api):
            assert not commands.give_up(ME, Speech("", "알렉스 소리 줄여 줘"), _turn(None))
            assert not api.said

    _run(check)


def test_연결이_끊기면_같은_event_id로_한_번만_다시_보낸다() -> None:
    """ID가 달라지면 음량이 두 번 줄 수 있다."""

    async def check() -> None:
        async with _commands() as (commands, api):
            api.replies = [None, _answer("done", reply="줄였어요.")]
            assert await _send(commands, Speech("", "알렉스 소리 줄여 줘", called=True))
            first, second = api.requests
            assert first == second
            assert api.heard == ["줄였어요."]

            api.replies, api.said = [None, None], []
            assert await _send(commands, Speech("", "알렉스 소리 줄여 줘", called=True))
            assert len(api.requests) == 4
            assert api.heard == [UNKNOWN]

    _run(check)


@pytest.mark.parametrize(
    "reply",
    [
        "{}",
        "not json",
        json.dumps(_answer("unheard-of")),
        json.dumps(_answer("done") | {"command_id": 1}),
    ],
)
def test_응답을_읽지_못하면_결과를_모른다고_알린다(reply: str) -> None:
    async def check() -> None:
        async with _commands() as (commands, api):
            api.replies = [reply]
            assert await _send(commands, Speech("", "원음 꺼 줘", called=True))
            assert api.heard == [UNKNOWN]

    _run(check)


def test_응답이_오지_않으면_기다림을_끝내고_결과를_모른다고_알린다() -> None:
    async def check() -> None:
        async with _commands() as (commands, api):
            api.replies, api.delay_seconds = [_answer("done")], 0.5
            with patch.object(voice_command, "RESPONSE_SECONDS", 0.05):
                assert await _send(commands, Speech("", "원음 꺼 줘", called=True))
            assert api.heard == [UNKNOWN]

    _run(check)


def test_서버에_연결하지_못하면_실행되지_않았다고_알린다() -> None:
    async def check() -> None:
        said: list[Reply] = []
        async with aiohttp.ClientSession() as session:
            # 1번 포트에는 서버가 없다.
            commands = VoiceCommands(
                session, "http://127.0.0.1:1", TOKEN, lambda _, reply: said.append(reply)
            )
            assert await _send(commands, Speech("", "원음 꺼 줘", called=True))
        assert [reply.text for reply in said] == [FAILED]

    _run(check)


def test_명령이_서버에_닿은_뒤_다시_연결하지_못하면_결과를_모른다고_알린다() -> None:
    """실행됐을 수 있다. 실패했다고 하면 다시 말해 음량이 한 번 더 줄어든다."""

    async def check() -> None:
        async with _commands() as (commands, api):
            refused = aiohttp.ClientConnectorError(Mock(), ConnectionRefusedError())
            failures = [aiohttp.ServerDisconnectedError(), refused]
            with patch.object(commands, "_post", AsyncMock(side_effect=failures)):
                assert await _send(commands, Speech("", "원음 꺼 줘", called=True))
            assert api.heard == [UNKNOWN]

    _run(check)


def test_끝났다는_알림이_먼저_온_질문은_읽지도_기다리지도_않는다() -> None:
    async def check() -> None:
        async with _commands() as (commands, api):
            commands.pending_ended({"command_id": "cmd_1", "participant_id": "p_1", "reply": None})
            api.replies = [QUESTION]
            assert await _send(commands, Speech("", "소리 줄여 줘", called=True))
            assert not api.said
            assert commands.turn_at("p_1", time.monotonic()) is None

    _run(check)


def test_응답을_기다리는_사이_나간_사람에게는_말하지_않고_질문도_남기지_않는다() -> None:
    async def check() -> None:
        async with _commands() as (commands, api):
            api.replies = [QUESTION]
            assert await _send(commands, Speech("", "소리 줄여 줘", called=True), here=False)
            assert not api.said
            assert commands.turn_at("p_1", time.monotonic()) is None

    _run(check)


def test_읽을_말이_없는_결과는_조용히_끝낸다() -> None:
    """“음성 명령 결과 듣기”를 끄면 서버가 `reply`를 비워 보낸다."""

    async def check() -> None:
        async with _commands() as (commands, api):
            api.replies = [_answer("done"), _answer("cancelled", "CONFIRM_EXPIRED")]
            assert await _send(commands, Speech("", "원음 꺼 줘", called=True))
            assert not api.said
            assert await _send(commands, Speech("", "응"), _turn())
            assert api.heard == [f"{EXPIRED} {DROPPED}"]

    _run(check)


@pytest.mark.parametrize(("listen_lang", "lang"), [("ja", "ja"), ("fr", "en")])
def test_워커가_만든_안내는_듣는_언어로_말한다(listen_lang: str, lang: str) -> None:
    async def check() -> None:
        speaker = Participant("p_1", "ko", listen_lang, True, False, None, "default_01")
        async with _commands() as (commands, api):
            api.replies = [500]
            await _send(commands, Speech("", SHORT), _turn(), speaker=speaker)
            [(_, reply)] = api.said
            messages = voice_command._MESSAGES
            assert reply == Reply(f"{messages['FAILED'][lang]} {messages['DROPPED'][lang]}", lang)

    _run(check)


def test_명령의_글과_답은_로그에_남기지_않는다(caplog: pytest.LogCaptureFixture) -> None:
    async def check() -> None:
        async with _commands() as (commands, api):
            api.replies = [_answer("done", reply="소희 소리를 줄였어요."), 500, "not json"]
            for _ in range(3):
                await _send(commands, Speech("아, 죽었다.", "소희 목소리 낮춰", called=True))

    with caplog.at_level("DEBUG", logger="interpretation"):
        _run(check)
    assert caplog.text.count("음성 명령: utterance_id=u_1") == 3
    for text in ("소희", "낮춰", "죽었다", TOKEN):
        assert text not in caplog.text


def _idle_commands(said: list[Reply]) -> VoiceCommands:
    """서버로 보내지 않고 답할 차례만 확인한다."""
    return VoiceCommands(None, "", TOKEN, lambda _, reply: said.append(reply))  # type: ignore[arg-type]


def test_부르기만_하면_정한_시간_안에_시작한_말만_명령으로_본다() -> None:
    commands = _idle_commands([])
    commands.called("p_1", 100.0)
    assert commands.turn_at("p_1", 99.9) is None  # 부르기 전에 시작한 말이다.
    assert commands.turn_at("p_1", 100 + CALL_SECONDS - 0.1)
    assert commands.turn_at("p_1", 100 + CALL_SECONDS) is None
    assert commands.turn_at("p_2", 101.0) is None


def test_답_후보가_나오면_차례를_끝내고_알아듣지_못했으면_되돌린다() -> None:
    commands = _idle_commands([])
    commands.called("p_1", 100.0)
    turn = commands.turn_at("p_1", 101.0)
    assert turn
    commands.take("p_1", turn)
    assert commands.turn_at("p_1", 101.0) is None
    commands.put_back("p_1", turn)
    assert commands.turn_at("p_1", 101.0) is turn
    # 그사이 새로 불렀으면 앞의 차례로 덮거나 끝내지 않는다.
    commands.called("p_1", 102.0)
    commands.put_back("p_1", turn)
    commands.take("p_1", turn)
    again = commands.turn_at("p_1", 102.0)
    assert again and again is not turn


@pytest.mark.parametrize("ended_first", [False, True])
def test_질문이_끝났다는_알림은_질문보다_먼저_와도_지킨다(ended_first: bool) -> None:
    async def check() -> None:
        async with _commands() as (commands, api):
            api.replies = [QUESTION]
            if ended_first:
                commands.pending_ended(ENDED)
            await _send(commands, Speech("", "소리 줄여 줘", called=True))
            if not ended_first:
                assert commands.turn_at("p_1", time.monotonic())
                commands.pending_ended(ENDED)
            assert commands.turn_at("p_1", time.monotonic()) is None

    _run(check)


def test_질문이_끝났다는_알림에_읽을_말이_있으면_그_사람에게_들려준다() -> None:
    said: list[Reply] = []
    commands = _idle_commands(said)
    commands.pending_ended(ENDED | {"reply": {"text": "줄였어요.", "lang": "ko"}})
    assert said == [Reply("줄였어요.", "ko")]


@pytest.mark.parametrize(
    "data",
    [{}, {"command_id": "cmd_1"}, ENDED | {"command_id": 1}, ENDED | {"reply": "줄였어요."}],
)
def test_읽을_수_없는_알림은_건너뛴다(data: dict) -> None:
    """예외가 새면 워커가 방에서 나가 통역이 멈춘다."""
    said: list[Reply] = []
    _idle_commands(said).pending_ended(data)
    assert not said
