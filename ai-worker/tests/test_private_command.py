"""음성 명령과 답이 팀원의 통역음, 통역 기록, 대체 원음으로 나가지 않는지 검증한다."""

import asyncio
import time
from collections.abc import AsyncIterator, Callable
from contextlib import asynccontextmanager
from dataclasses import replace
from unittest.mock import AsyncMock, Mock, patch

import aiohttp
import pytest
from aiohttp import web
from aiohttp.test_utils import TestServer
from test_worker_recovery import _call, _settle, _voice

from interpretation.listener_tracks import AGENT_ID
from interpretation.stages.stt import SttRequest, SttResult
from interpretation.stages.translation import TranslationRequest, TranslationResult
from interpretation.stages.tts import TtsRequest, TtsResult
from interpretation.voice_command import VoiceCommands
from interpretation.worker import STT_SAMPLE_RATE_HZ, Interpreter, Utterance

SPOKEN = bytes(STT_SAMPLE_RATE_HZ * 2)  # 1초. 짧으면 대체 원음이 만들어지지 않는다.
ASK = "누구 소리를 줄일까요?"
NOT_FOUND = "명령을 알아듣지 못했어요. 다시 말해 주세요."
DROPPED = "방금 한 말의 첫 문장은 팀에 통역되지 않았어요."


def _answer(state: str, code: str | None = None, reply: str | None = None) -> dict:
    return {
        "command_id": "cmd_1",
        "state": state,
        "code": code,
        "reply": reply and {"text": reply, "lang": "ko"},
    }


class Call:
    """speaker는 한국어로, one과 two는 영어로 듣는 통화. 모두 한국어로 말한다."""

    def __init__(self, app: Interpreter) -> None:
        self.app = app
        # 서버가 차례로 돌려줄 응답과, 응답하기 전에 기다릴 신호
        self.answers: list[dict] = []
        self.held: asyncio.Event | None = None
        self.sent: list[tuple[str | None, str]] = []
        self.translated: list[str] = []
        self.translation_fails = False
        self.tts_fails = False
        self.recorded: list[str] = []
        # 팀원이 들은 말(말한 사람, 글)과 명령한 사람이 들은 답
        self.team: list[tuple[str, str]] = []
        self.replies: list[str] = []
        self._texts: dict[str, str] = {}

    async def receive(self, request: web.Request) -> web.Response:
        body = await request.json()
        self.sent.append((body["command_id"], body["text"]))
        answer = self.answers.pop(0)
        if self.held:
            await self.held.wait()
        return web.json_response(answer)

    async def recognize(self, request: SttRequest, *_: object, **__: object) -> SttResult:
        text = self._texts[request.utterance_id]
        return SttResult(
            request.utterance_id,
            request.participant_id,
            request.speak_lang,
            is_final=True,
            text=text,
            words=(),
            is_urgent=False,
            is_cancel="취소" in text,
            duration_ms=0,
            error_code=None,
        )

    async def translate(self, request: TranslationRequest, **_: object) -> TranslationResult:
        self.translated.append(request.text)
        if self.translation_fails:
            raise ConnectionError
        return TranslationResult(
            request.utterance_id,
            request.participant_id,
            request.target_lang,
            request.text,
            is_urgent=False,
            is_cancel=False,
            duration_ms=0,
            error_code=None,
        )

    async def speak(
        self, request: TtsRequest, play: Callable[[bytes], None], **_: object
    ) -> TtsResult:
        if request.participant_id == AGENT_ID:
            self.replies.append(request.text)
        elif self.tts_fails:
            raise ConnectionError
        else:
            self.team.append((request.participant_id, request.text))
        return await _voice(request, play, fetch_wav=None, timeout_ms=0)

    def begin(self, text: str, who: str = "speaker") -> Utterance:
        speech = self.app._begin(who)
        assert speech
        self._texts[speech.utterance_id] = text
        return speech

    def end(self, speech: Utterance) -> None:
        self.app._end(speech, bytearray(SPOKEN), time.monotonic())

    def say(self, text: str, who: str = "speaker") -> None:
        self.end(self.begin(text, who))

    async def finish(self) -> None:
        """통역과 답이 모두 끝날 때까지 기다린다."""
        while self.app._tasks:
            await asyncio.gather(*self.app._tasks)
            await asyncio.sleep(0)
        await self.app._player.drain()

    async def ask(self) -> None:
        """대상을 말하지 않은 명령으로 서버의 질문을 받는다."""
        self.answers.append(_answer("clarifying", reply=ASK))
        self.say("핑퐁아 소리 줄여 줘")
        await self.finish()
        assert self.replies == [ASK]
        self.sent.clear()
        self.replies.clear()

    def played(self, listener_id: str, speaker_id: str) -> int:
        return self.app._tracks.sources[listener_id, speaker_id].capture_frame.await_count


@asynccontextmanager
async def _commanding() -> AsyncIterator[Call]:
    calls: list[Call] = []

    async def speak(*args: object, **options: object) -> TtsResult:
        return await calls[0].speak(*args, **options)  # type: ignore[arg-type]

    async with _call(speak) as (app, room), aiohttp.ClientSession() as session:
        call = Call(app)
        calls.append(call)
        room.local_participant.publish_track = AsyncMock(
            side_effect=lambda _: Mock(sid="track", wait_for_subscription=AsyncMock())
        )
        api = web.Application()
        api.router.add_post("/internal/voice-commands", call.receive)
        app._reports.add_utterance = lambda *args: call.recorded.append(args[5])
        async with TestServer(api) as server:
            app._commands = VoiceCommands(
                session, str(server.make_url("/")), "a" * 32, app._say_reply
            )
            with (
                patch("interpretation.worker.transcribe", call.recognize),
                patch("interpretation.worker.translate", call.translate),
            ):
                yield call


def _run(check: Callable[[Call], object]) -> None:
    async def run() -> None:
        async with _commanding() as call:
            await check(call)  # type: ignore[misc]

    asyncio.run(run())


def test_명령은_어디에도_나가지_않고_이어진_대화만_통역된다() -> None:
    async def check(call: Call) -> None:
        call.answers = [_answer("done", reply="소희 소리를 줄였어요.")]
        call.say("핑퐁아, 소희 목소리 낮춰. 아, 죽었다.")
        await call.finish()
        assert call.sent == [(None, "소희 목소리 낮춰.")]
        assert call.translated == call.recorded == ["아, 죽었다."]
        assert call.team == [("speaker", "아, 죽었다.")]
        assert call.played("one", "speaker") == call.played("two", "speaker") == 1

    _run(check)


def test_답은_명령한_사람의_트랙으로만_나간다() -> None:
    async def check(call: Call) -> None:
        call.answers = [_answer("done", reply="소희 소리를 줄였어요.")]
        call.say("핑퐁아, 소희 목소리 낮춰.")
        await call.finish()
        assert call.replies == ["소희 소리를 줄였어요."]
        assert call.played("speaker", AGENT_ID) == 1
        assert [key for key in call.app._tracks.sources if key[1] == AGENT_ID] == [
            ("speaker", AGENT_ID)
        ]
        # 명령뿐인 말은 번역하지도 기록하지도 않는다.
        assert not call.translated and not call.recorded and not call.team

    _run(check)


def test_명령뿐인_말_뒤에_다른_사람의_통역이_멈추지_않는다() -> None:
    """명령뿐인 말의 재생 번호를 비워 두면 재생기가 그 번호를 기다린다."""

    async def check(call: Call) -> None:
        call.answers = [_answer("done")]
        call.say("핑퐁아, 원음 꺼 줘.")
        call.say("왼쪽이야!", "one")
        await call.finish()
        assert call.team == [("one", "왼쪽이야!")]
        assert call.played("two", "one") == 1

    _run(check)


def test_명령에_든_취소는_앞말의_통역을_취소하지_않는다() -> None:
    async def check(call: Call) -> None:
        call.answers = [_answer("done")]
        call.say("뒤에 적!")
        with patch.object(call.app._player, "cancel") as cancel:
            call.say("핑퐁아, 원음 취소해 줘. 가자.")
            await call.finish()
            cancel.assert_not_called()
        assert call.recorded == ["뒤에 적!", "가자."]

    _run(check)


@pytest.mark.parametrize("stage", ["translation", "tts"])
@pytest.mark.parametrize("command", [False, True])
def test_명령이_섞인_말은_통역에_실패해도_원음을_보내지_않는다(command: bool, stage: str) -> None:
    """일반 대화로는 원음이 나가는 것을 함께 확인해, 시험이 원음을 놓치지 않음을 보인다."""

    async def check(call: Call) -> None:
        call.answers = [_answer("done")]
        call.translation_fails = stage == "translation"
        call.tts_fails = stage == "tts"
        call.say("핑퐁아, 소희 낮춰. 아, 죽었다." if command else "아, 죽었다.")
        await call.finish()
        assert call.played("one", "speaker") == 0 if command else call.played("one", "speaker") > 0
        # 원음이 없어도 실패한 통역의 기록을 남긴다. 남긴 뒤에는 여기서 사라진다.
        assert not call.app._latencies

    _run(check)


def test_부르고_쉰_뒤의_말을_새_명령으로_보낸다() -> None:
    async def check(call: Call) -> None:
        call.answers = [_answer("done", reply="소희 소리를 줄였어요.")]
        call.say("핑퐁아")
        await call.finish()
        assert not call.sent
        call.say("소희 목소리 낮춰. 아, 죽었다.")
        await call.finish()
        assert call.sent == [(None, "소희 목소리 낮춰.")]
        assert call.team == [("speaker", "아, 죽었다.")]
        # 한 번 부르면 명령도 하나다. 그 뒤의 말은 서버로 보내지 않는다.
        call.say("이제 가자.")
        await call.finish()
        assert len(call.sent) == 1
        assert call.team[1:] == [("speaker", "이제 가자.")]

    _run(check)


@pytest.mark.parametrize(
    ("answer", "team"),
    [
        (_answer("done", reply="알렉스 소리를 줄였어요."), "왼쪽이야."),
        (_answer("clarifying", "COMMAND_NOT_FOUND"), "뒤에 적! 왼쪽이야."),
    ],
)
def test_되물은_뒤의_말은_답이면_나머지만_아니면_전체를_통역한다(answer: dict, team: str) -> None:
    async def check(call: Call) -> None:
        await call.ask()
        call.answers = [answer]
        call.say("뒤에 적! 왼쪽이야.")
        await call.finish()
        assert call.sent == [("cmd_1", "뒤에 적!")]
        assert call.team == [("speaker", team)]
        assert call.recorded == [team]

    _run(check)


@pytest.mark.parametrize(
    ("text", "team", "replies"),
    [
        ("야야야 뒤에 적 있어!!!", ["야야야 뒤에 적 있어!!!"], []),
        ("뒤에 적!", [], [DROPPED]),
        ("야야야! 뒤에 적 있어!", ["뒤에 적 있어!"], [DROPPED]),
    ],
)
def test_서버가_늦으면_되물은_뒤의_긴_말은_통역하고_짧은_말은_알린다(
    text: str, team: list[str], replies: list[str]
) -> None:
    async def check(call: Call) -> None:
        await call.ask()
        call.held = asyncio.Event()
        call.answers = [_answer("clarifying", "COMMAND_NOT_FOUND")]
        with patch("interpretation.worker.VERDICT_SECONDS", 0.1):
            call.say(text)
            await asyncio.gather(*call.app._interpreting)
        # 서버는 아직 답하지 않았다.
        assert [spoken for _, spoken in call.team] == team
        call.held.set()
        await call.finish()
        assert [spoken for _, spoken in call.team] == team
        assert call.replies == replies

    _run(check)


def test_서버가_늦으면_부르기만_한_뒤의_말은_통역하지_않고_나중에_알린다() -> None:
    async def check(call: Call) -> None:
        call.say("핑퐁아")
        await call.finish()
        call.held = asyncio.Event()
        call.answers = [_answer("rejected", "COMMAND_NOT_FOUND")]
        with patch("interpretation.worker.VERDICT_SECONDS", 0.1):
            call.say("왼쪽으로 가자 지금.")
            await asyncio.gather(*call.app._interpreting)
        assert not call.replies
        call.held.set()
        await call.finish()
        assert not call.team
        assert call.replies == [NOT_FOUND]

    _run(check)


def test_답인지_기다리는_동안_다른_사람은_바로_통역되고_같은_사람의_순서는_지킨다() -> None:
    async def check(call: Call) -> None:
        await call.ask()
        call.held = asyncio.Event()
        call.answers = [_answer("clarifying", "COMMAND_NOT_FOUND")]
        call.say("뒤에 적!")
        call.say("왼쪽이야!")
        call.say("여기야!", "one")
        # 합성했더라도 앞의 재생 번호가 비어 있으면 들리지 않으므로 실제로 내보낸 소리를 본다.
        while not call.played("two", "one"):  # noqa: ASYNC110 - 재생 시점은 알려 주지 않는다.
            await asyncio.sleep(0.01)
        await asyncio.sleep(0.05)
        assert call.team == [("one", "여기야!")]
        call.held.set()
        await call.finish()
        assert call.team[1:] == [("speaker", "뒤에 적!"), ("speaker", "왼쪽이야!")]
        assert len(call.sent) == 1

    _run(check)


def test_말하는_사이_질문을_받아도_그_말은_답이_아니다() -> None:
    """질문을 듣기 전에 시작한 말이다. 끝날 때를 기준으로 하면 대화가 서버로 간다."""

    async def check(call: Call) -> None:
        speech = call.begin("뒤에 적!", "speaker")
        call.app._stop_speaking(speech)
        await call.ask()
        call.end(speech)
        await call.finish()
        assert not call.sent
        assert call.team == [("speaker", "뒤에 적!")]

    _run(check)


@pytest.mark.parametrize("text", ["핑퐁아, 소희 낮춰. 아, 죽었다.", "응. 아, 죽었다."])
def test_말이_끝나기_전에_준비한_번역에서도_명령과_답을_뺀다(text: str) -> None:
    async def check(call: Call) -> None:
        called = text.startswith("핑퐁아")
        if not called:
            await call.ask()
        call.answers = [_answer("done")]
        speech = call.begin(text)
        with patch("interpretation.worker._has_speech", return_value=True):
            call.app._prepare(speech, bytearray(SPOKEN), 0.2)
        assert speech.draft
        await asyncio.gather(*speech.draft.translations.values())
        assert not call.sent  # 말이 이어질 수 있어 말끝이 확인되기 전에는 보내지 않는다.
        call.end(speech)
        await call.finish()
        assert len(call.sent) == 1
        assert call.team == [("speaker", "아, 죽었다.")]
        # 답인지는 서버가 정하므로 준비한 번역에는 답이 들어간다. 쓰지 않고 다시 번역한다.
        assert call.translated == ["아, 죽었다."] if called else [text, "아, 죽었다."]

    _run(check)


def test_질문이_오기_전에_다시_부르면_다음_말을_새_명령으로_보낸다() -> None:
    """앞 질문의 ID를 붙이면 답이 아니라는 응답을 받고 명령이 팀에 통역된다."""

    async def check(call: Call) -> None:
        call.held = asyncio.Event()
        call.answers = [_answer("clarifying", reply=ASK), _answer("done")]
        call.say("핑퐁아 소리 줄여 줘")
        while not call.sent:  # noqa: ASYNC110 - 서버가 요청을 받을 때까지 기다린다.
            await asyncio.sleep(0.01)
        call.say("핑퐁아")
        await asyncio.gather(*call.app._interpreting)
        call.held.set()
        await call.finish()
        assert call.replies == [ASK]
        call.say("민수 음소거해 줘")
        await call.finish()
        assert call.sent[1:] == [(None, "민수 음소거해 줘")]
        assert not call.team

    _run(check)


def test_취소라고_답해도_앞말의_통역을_취소하지_않는다() -> None:
    async def check(call: Call) -> None:
        call.say("뒤에 적!")
        await call.ask()
        call.answers = [_answer("cancelled")]
        with patch.object(call.app._player, "cancel") as cancel:
            call.say("취소. 가자!")
            await call.finish()
            cancel.assert_not_called()
        assert [text for _, text in call.team] == ["뒤에 적!", "가자!"]

    _run(check)


def test_인식하지_못한_답은_원음도_보내지_않고_다시_기다린다() -> None:
    async def check(call: Call) -> None:
        await call.ask()
        with patch("interpretation.worker.transcribe", AsyncMock(side_effect=ConnectionError)):
            call.say("알렉스")
            await call.finish()
        assert call.played("one", "speaker") == 0
        call.answers = [_answer("done")]
        call.say("알렉스")
        await call.finish()
        assert call.sent == [("cmd_1", "알렉스")]
        assert not call.team

    _run(check)


@pytest.mark.parametrize("gone", ["left", "reconnected"])
def test_명령한_사람이_나가거나_다시_들어오면_답과_질문을_버린다(gone: str) -> None:
    async def check(call: Call) -> None:
        room = call.app._room
        call.held = asyncio.Event()
        call.answers = [_answer("clarifying", reply=ASK)]
        call.say("핑퐁아 소리 줄여 줘")
        while not call.sent:  # noqa: ASYNC110 - 서버가 요청을 받을 때까지 기다린다.
            await asyncio.sleep(0.01)
        del room.remote_participants["speaker"]
        if gone == "reconnected":
            room.remote_participants["speaker"] = Mock(identity="speaker", sid="again")
        call.app._update_listeners()
        call.held.set()
        await call.finish()
        assert not call.replies
        assert call.app._commands.turn_at("speaker", time.monotonic()) is None

    _run(check)


def test_질문을_들은_사람이_다시_들어오면_첫_말을_답으로_보지_않는다() -> None:
    async def check(call: Call) -> None:
        await call.ask()
        call.app._room.remote_participants["speaker"] = Mock(identity="speaker", sid="again")
        call.app._update_listeners()
        await _settle(call.app)
        call.say("이제 가자.")
        await call.finish()
        assert not call.sent
        assert call.team == [("speaker", "이제 가자.")]

    _run(check)


def test_언어를_바꾸거나_통역을_꺼도_답_트랙은_남긴다() -> None:
    async def check(call: Call) -> None:
        call.answers = [_answer("done", reply="줄였어요."), _answer("done", reply="줄였어요.")]
        call.say("핑퐁아, 소희 낮춰.")
        await call.finish()
        app = call.app
        source = app._tracks.sources["speaker", AGENT_ID]
        state = app._state
        assert state
        me = replace(state.participants["speaker"], listen_lang="ja", interpretation_on=False)
        app._set_state(replace(state, version=2, participants=state.participants | {"speaker": me}))
        await _settle(app)
        assert app._tracks.sources["speaker", AGENT_ID] is source
        call.say("핑퐁아, 소희 낮춰.")
        await call.finish()
        assert source.capture_frame.await_count == 2

    _run(check)


def test_답을_합성하지_못하거나_트랙을_만들지_못해도_통역은_이어진다(
    caplog: pytest.LogCaptureFixture,
) -> None:
    """`_call`은 끝날 때 워커가 방에서 나가지 않았는지도 확인한다."""

    async def check(call: Call) -> None:
        call.answers = [_answer("done", reply="줄였어요."), _answer("done", reply="줄였어요.")]
        with patch(
            "interpretation.worker.synthesize_default", AsyncMock(side_effect=ConnectionError)
        ):
            call.say("핑퐁아, 소희 낮춰.")
            await call.finish()
        with patch.object(call.app._tracks, "publish", AsyncMock(side_effect=ConnectionError)):
            call.say("핑퐁아, 소희 낮춰.")
            await call.finish()
        assert not call.replies
        call.say("이제 가자.")
        await call.finish()
        assert call.team == [("speaker", "이제 가자.")]

    with caplog.at_level("INFO"):
        _run(check)
    assert "음성 명령의 답을 들려주지 못했습니다" in caplog.text
    assert "줄였어요" not in caplog.text


def test_답은_브라우저가_트랙을_받은_뒤에_재생한다() -> None:
    """처음 부를 때 트랙을 만들므로 바로 재생하면 앞부분이 들리지 않는다."""

    async def check(call: Call) -> None:
        subscribed = asyncio.Event()
        track = Mock(sid="track", wait_for_subscription=subscribed.wait)
        call.app._room.local_participant.publish_track = AsyncMock(return_value=track)
        call.answers = [_answer("done", reply="줄였어요.")]
        call.say("핑퐁아, 소희 낮춰.")
        while not call.replies:  # noqa: ASYNC110 - 답의 합성이 끝날 때까지 기다린다.
            await asyncio.sleep(0.01)
        await asyncio.sleep(0.05)
        assert call.played("speaker", AGENT_ID) == 0
        subscribed.set()
        await call.finish()
        assert call.played("speaker", AGENT_ID) == 1

    _run(check)


def test_답_두_개는_겹치지_않고_차례로_들린다() -> None:
    async def check(call: Call) -> None:
        call.answers = [_answer("done", reply="첫째"), _answer("done", reply="둘째")]
        speaking, most = 0, 0

        async def slow(*args: object) -> None:
            nonlocal speaking, most
            speaking += 1
            most = max(most, speaking)
            await asyncio.sleep(0.02)
            speaking -= 1

        with patch.object(call.app._replies, "_output", slow):
            call.say("핑퐁아, 소희 낮춰.")
            call.say("핑퐁아, 민수 낮춰.")
            await call.finish()
        assert sorted(call.replies) == ["둘째", "첫째"]
        assert most == 1

    _run(check)


def test_단축키는_발신자_세션만_한번_열고_첫_문장을_보호한다() -> None:
    import json
    from pathlib import Path

    from livekit import rtc

    contract = json.loads(
        (Path(__file__).parents[2] / "contracts/call/agent-wake.json").read_text()
    )

    async def check(call: Call) -> None:
        app = call.app
        person = app._room.remote_participants["speaker"]
        person.kind = rtc.ParticipantKind.PARTICIPANT_KIND_STANDARD
        payload = {**contract["payload"], "participant_sid": person.sid}
        request = rtc.RpcInvocationData("id", "speaker", json.dumps(payload), 5, contract["method"])
        ready, busy, unavailable = contract["responses"]
        assert app.wake(request) == unavailable
        track = Mock(muted=False)
        app._microphones["speaker"] = (track, Mock(aclose=AsyncMock()))
        assert app.wake(replace(request, caller_identity="one")) == unavailable
        assert app.wake(replace(request, payload="old")) == unavailable
        for invalid in (
            [],
            {},
            {**payload, "participant_sid": "old"},
            {**payload, "sent_at_ms": True},
        ):
            assert app.wake(replace(request, payload=json.dumps(invalid))) == unavailable
        for delay in (5000, 8000, -2000, 3000):
            delayed = {**payload, "sent_at_ms": payload["sent_at_ms"] - delay}
            response = app.wake(replace(request, payload=json.dumps(delayed)))
            if delay == 3000:
                assert response == ready
                turn = app._commands.turn_at("speaker", time.monotonic())
                assert turn and turn.until - turn.opened_at == pytest.approx(2)
                app._cancel_shortcuts()
                assert app.wake(request) == unavailable
                payload["sent_at_ms"] += 100
                clock.return_value += 100_000_000
                request = replace(request, payload=json.dumps(payload))
            else:
                assert response == unavailable
            assert not app._commands.turn_at("speaker", time.monotonic())
        track.muted = True
        assert app.wake(request) == unavailable
        track.muted = False
        assert app.wake(request) == ready
        turn = app._commands.turn_at("speaker", time.monotonic())
        assert turn and turn.until - turn.opened_at == 5
        assert not app._commands.turn_at("speaker", turn.until)
        assert not app._commands.turn_at("one", time.monotonic())
        assert app.wake(request) == busy
        call.answers = [_answer("rejected", "COMMAND_NOT_FOUND")]
        call.say("소리 낮춰. 오른쪽이야!")
        await call.finish()
        assert call.sent == [(None, "소리 낮춰.")]
        assert call.translated == call.recorded == ["오른쪽이야!"]
        assert not app._commands.turn_at("speaker", time.monotonic())
        assert app.wake(request) == ready
        app._muted(person, Mock(source=rtc.TrackSource.SOURCE_MICROPHONE))
        assert not app._commands.turn_at("speaker", time.monotonic())

        assert app.wake(request) == unavailable
        payload["sent_at_ms"] += 100
        clock.return_value += 100_000_000
        assert app.wake(replace(request, payload=json.dumps(payload))) == ready
        call.answers = [_answer("done")]
        call.say("원음 꺼 줘. 핑퐁아, 방 코드 알려줘. 왼쪽!")
        await call.finish()
        assert call.sent[-1] == (None, "원음 꺼 줘.")
        assert call.translated == ["오른쪽이야!", "왼쪽!"]

    with patch("time.time_ns", return_value=contract["payload"]["sent_at_ms"] * 1_000_000) as clock:
        _run(check)
