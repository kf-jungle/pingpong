"""통역 기록과 확인용 글이 빠지거나 겹치지 않고, 전송이 실패해도 통역이 그대로인지 검증한다."""

import asyncio
import itertools
import json
import logging
import time
from collections.abc import AsyncIterator, Callable, Iterable
from contextlib import asynccontextmanager
from dataclasses import replace
from datetime import datetime, timedelta
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, Mock, patch

import aiohttp
import pytest
from aiohttp import web
from aiohttp.test_utils import TestServer
from livekit.agents.vad import VADEventType
from test_worker_recovery import PCM, _call, _say, _voice

from interpretation import quality_reports
from interpretation.latency import Latency
from interpretation.quality_reports import QualityReports
from interpretation.stages.stt import SttRequest, SttResult
from interpretation.stages.translation import TranslationRequest, TranslationResult
from interpretation.stages.tts import TtsRequest, TtsResult
from interpretation.worker import STT_SAMPLE_RATE_HZ

CONTRACTS = Path(__file__).resolve().parents[2] / "contracts" / "internal"
EXAMPLE = json.loads((CONTRACTS / "quality.recorded.json").read_text("utf-8"))["events"][0]
UTTERANCE = json.loads((CONTRACTS / "utterance.finalized.json").read_text("utf-8"))["events"][0]
TOKEN = "a" * 32


def _latency(utterance_id: str = "u_1") -> Latency:
    ended_at = time.monotonic() - 1.575
    return Latency(1, utterance_id, "ko", "en", ended_at, 500, 2400, 110, 340, 620, None, "default")


class ApiServer:
    """`event_id`마다 한 번만 저장하고, 형식이 틀린 기록이 섞이면 묶음 전체를 거절한다."""

    def __init__(self) -> None:
        self.saved: dict[str, dict] = {}
        self.requests: list[list[str]] = []
        # 요청을 처리한 뒤 돌려줄 상태. 비면 204다.
        self.replies: list[int] = []
        self.hanging = False

    async def receive(self, request: web.Request) -> web.Response:
        events = (await request.json())["events"]
        self.requests.append([event["event_id"] for event in events])
        if self.hanging:
            await asyncio.sleep(60)
        if request.headers["Authorization"] != "Bearer " + TOKEN:
            return web.Response(status=401)
        if any(event["data"]["utterance_id"] == "bad" for event in events):
            return web.Response(status=422)
        for event in events:
            self.saved.setdefault(event["event_id"], event)
        return web.Response(status=self.replies.pop(0) if self.replies else 204)


@asynccontextmanager
async def _reports(token: str = TOKEN) -> AsyncIterator[tuple[QualityReports, ApiServer]]:
    api = ApiServer()
    app = web.Application()
    app.router.add_post("/internal/ai-events", api.receive)
    async with TestServer(app) as server, aiohttp.ClientSession() as session:
        yield QualityReports(session, str(server.make_url("/")), token), api


def _of(events: Iterable[dict], event_type: str) -> list[dict]:
    return [event for event in events if event["type"] == event_type]


def _run(check: Callable) -> None:
    asyncio.run(asyncio.wait_for(check(), 10))


def test_matches_contract_without_conversation() -> None:
    """계약 예시와 항목이 같고, 말한 사람과 대화 내용은 보내지 않는다."""

    async def check() -> None:
        async with _reports() as (reports, api):
            reports.add("r_1", _latency(), "interpreted", 1575)
            await reports._send_pending()
            [event] = api.saved.values()
            assert event.keys() == EXAMPLE.keys()
            assert event["data"].keys() == EXAMPLE["data"].keys()
            same = {key: value for key, value in EXAMPLE["data"].items() if not key.endswith("_at")}
            assert {key: event["data"][key] for key in same} == same

    _run(check)


@pytest.mark.parametrize("failed_lang", [None, "zh"])
def test_sends_text_once_after_last_translation(
    failed_lang: str | None, caplog: pytest.LogCaptureFixture
) -> None:
    """합성을 기다리지 않고 언어별 번역문을 한 번에 보낸다. 로그에는 글을 남기지 않는다."""
    example = UTTERANCE["data"]
    hold, sent = asyncio.Event(), asyncio.Event()

    async def voice(*_: object, **__: object) -> TtsResult:
        await hold.wait()
        raise TimeoutError

    async def recognize(request: SttRequest, *_: object, **__: object) -> SttResult:
        return SttResult(
            request.utterance_id,
            request.participant_id,
            request.speak_lang,
            is_final=True,
            text=example["source_text"],
            words=(),
            is_urgent=False,
            is_cancel=False,
            duration_ms=0,
            error_code=None,
        )

    async def translate(request: TranslationRequest, **_: object) -> TranslationResult:
        # 늦게 끝난 언어까지 기다렸다가 보내는지 본다.
        await asyncio.sleep(0.02 if request.target_lang == "zh" else 0)
        if request.target_lang == failed_lang:
            raise ConnectionError(example["source_text"])
        return TranslationResult(
            request.utterance_id,
            request.participant_id,
            request.target_lang,
            example["translations"][request.target_lang],
            is_urgent=False,
            is_cancel=False,
            duration_ms=0,
            error_code=None,
        )

    async def check() -> None:
        async with _reports() as (reports, _), _call(voice) as (app, _):
            app._reports = reports
            state = app._state
            assert state
            two = replace(state.participants["two"], listen_lang="zh")
            app._set_state(replace(state, participants={**state.participants, "two": two}))
            await asyncio.gather(*app._tasks)
            with (
                patch("interpretation.worker.transcribe", recognize),
                patch("interpretation.worker.translate", translate),
            ):
                add = reports.add_utterance
                reports.add_utterance = lambda *args: (add(*args), sent.set())
                # 2초 전에 말을 시작했다.
                spoken = bytearray(2 * STT_SAMPLE_RATE_HZ * 2)
                speech = app._begin("speaker", spoken)
                assert speech
                app._end(speech, spoken, time.monotonic())
                # 번역하는 사이 듣는 언어를 바꿔도, 들은 언어는 말할 때의 것이다.
                app._set_state(state)
                await sent.wait()  # 합성은 아직 멈춰 있다.
                hold.set()
                await asyncio.gather(*app._interpreting)
            [event] = _of(reports._pending.values(), "utterance.finalized")
            assert event.keys() == UTTERANCE.keys()
            translations = dict(example["translations"])
            listeners = {"one": "en", "two": "zh"}
            if failed_lang:
                del translations[failed_lang]
                del listeners["two"]
            assert event["data"] == example | {
                "utterance_id": event["data"]["utterance_id"],
                "participant_id": "speaker",
                "started_at": event["data"]["started_at"],
                "translations": translations,
                "listeners": listeners,
            }
            started_at, at = (
                datetime.fromisoformat(value)
                for value in (event["data"]["started_at"], event["at"])
            )
            assert 2 <= (at - started_at).total_seconds() < 4

    with caplog.at_level("INFO"):
        _run(check)
    for text in (example["source_text"], *example["translations"].values()):
        assert text not in caplog.text


def test_keeps_start_time_of_interrupted_and_split_speech() -> None:
    """말하는 사이 소리가 끊기거나 길어서 둘로 나눠도, 시작한 시각이 뒤로 밀리지 않는다."""
    frame = SimpleNamespace(data=bytes(320))  # 0.01초

    class Speech:
        push_frame = end_input = Mock()
        aclose = AsyncMock()

        async def __aiter__(self) -> AsyncIterator[SimpleNamespace]:
            for event_type in (
                VADEventType.START_OF_SPEECH,
                VADEventType.INFERENCE_DONE,  # 여기서 길이를 넘겨 나눈다.
                VADEventType.INFERENCE_DONE,
                VADEventType.END_OF_SPEECH,
            ):
                yield SimpleNamespace(
                    type=event_type,
                    frames=[frame],
                    raw_accumulated_silence=0,
                    silence_duration=0,
                )
                await asyncio.sleep(0.2)

    async def check() -> None:
        async with _call() as (app, _):
            audio = MagicMock(aclose=AsyncMock())
            app._microphones["speaker"] = (Mock(), audio)
            app._vad.stream.return_value = Speech()
            with (
                patch("interpretation.worker.MAX_UTTERANCE_SECONDS", 0.02),
                patch("interpretation.worker._has_speech", return_value=True),
                patch.object(app, "_end") as end,
            ):
                began = time.monotonic()
                await app._listen(audio, "speaker")
            first, second = (call.args[0].started_at - began for call in end.call_args_list)
            assert first == pytest.approx(-0.01, abs=0.1)
            assert second == pytest.approx(0.2, abs=0.1)

    _run(check)


def test_sends_no_text_without_recognition() -> None:
    async def check() -> None:
        async with _reports() as (reports, _), _call() as (app, _):
            app._reports = reports
            with patch("interpretation.worker.transcribe", AsyncMock(side_effect=ConnectionError)):
                _say(app)
                await asyncio.gather(*app._interpreting)
            assert not _of(reports._pending.values(), "utterance.finalized")

    _run(check)


def test_resends_lost_reply_and_keeps_records_during_outage() -> None:
    """저장한 뒤 응답을 잃어도 같은 번호로 다시 보내고, 장애 동안 쌓인 기록도 모두 보낸다."""

    async def check() -> None:
        async with _reports() as (reports, api):
            api.replies = [503, 503]
            reports.add("r_1", _latency("u_1"), "interpreted", 1575)
            await reports._send_pending()
            reports.add("r_1", _latency("u_2"), "skipped", None)
            await reports._send_pending()
            assert len(reports._pending) == 2
            await reports._send_pending()
            assert not reports._pending
            assert [e["data"]["utterance_id"] for e in api.saved.values()] == ["u_1", "u_2"]
            assert api.requests[0][0] == api.requests[1][0] == api.requests[2][0]

    _run(check)


def test_drops_only_rejected_record() -> None:
    """형식이 틀린 기록만 버리고 함께 보낸 기록은 저장한다."""

    async def check() -> None:
        async with _reports() as (reports, api):
            for utterance_id in ("u_1", "bad", "u_2"):
                reports.add("r_1", _latency(utterance_id), "interpreted", 1575)
            await reports._send_pending()
            assert [e["data"]["utterance_id"] for e in api.saved.values()] == ["u_1", "u_2"]
            assert not reports._pending

    _run(check)


@pytest.mark.parametrize(("token", "requests"), [("", 0), ("b" * 32, 1)])
def test_stops_without_valid_token(token: str, requests: int) -> None:
    """토큰이 없거나 거절되면 다시 시도하지 않는다."""

    async def check() -> None:
        async with _reports(token) as (reports, api):
            for _ in range(3):
                reports.add("r_1", _latency(), "interpreted", 1575)
                await reports._send_pending()
            assert len(api.requests) == requests
            assert not reports._pending

    _run(check)


def test_drops_oldest_when_full() -> None:
    async def check() -> None:
        async with _reports() as (reports, _):
            for number in range(quality_reports.MAX_PENDING + 1):
                reports.add("r_1", _latency(f"u_{number}"), "interpreted", 1575)
            first = next(iter(reports._pending.values()))
            assert len(reports._pending) == quality_reports.MAX_PENDING
            assert first["data"]["utterance_id"] == "u_1"

    _run(check)


def test_keeps_text_for_checks_before_records_when_full() -> None:
    async def check() -> None:
        async with _reports() as (reports, _):
            for number in range(quality_reports.MAX_PENDING + 1):
                if number < 2:
                    reports.add_utterance(
                        "r_1", f"t_{number}", "p_1", 0, "ko", "글", {"en": "text"}, {"p_2": "en"}
                    )
                else:
                    reports.add_playback("r_1", 0, {"utterance_id": f"u_{number}"})
            kept = [event["data"]["utterance_id"] for event in reports._pending.values()]
            assert kept[:3] == ["t_0", "t_1", "u_3"]
            assert len(kept) == quality_reports.MAX_PENDING

    _run(check)


def test_forgets_unsent_text_after_consented_time() -> None:
    """서버가 오래 멈춰도 동의받은 시간보다 오래 글을 들고 있지 않는다. 품질 기록은 남긴다."""

    async def check() -> None:
        async with _reports() as (reports, api):
            api.replies = [503, 503]
            reports.add("r_1", _latency(), "interpreted", 1575)
            reports.add_utterance(
                "r_1", "u_1", "p_1", 0, "ko", "쟤 개피야", {"en": "He is one shot"}, {"p_2": "en"}
            )
            await reports._send_pending()
            assert len(reports._pending) == 2
            with patch.object(quality_reports, "TEXT_LIFETIME", -timedelta(seconds=1)):
                await reports._send_pending()
            assert [event["type"] for event in reports._pending.values()] == ["quality.recorded"]

    _run(check)


def test_forgets_unsent_text_when_speaker_leaves() -> None:
    """서버가 멈춘 동안 화자가 나가면 그 사람의 글만 지운다.

    방 상태를 못 읽었을 때는 나간 것이 아니므로 지우지 않는다.
    """

    async def check() -> None:
        async with _reports() as (reports, _), _call(None) as (app, _):
            app._reports = reports
            for speaker in ("speaker", "two"):
                reports.add(app._room.name, _latency(), "interpreted", 1575)
                reports.add_utterance(
                    app._room.name,
                    "u_" + speaker,
                    speaker,
                    0,
                    "ko",
                    "응",
                    {"en": "Yes"},
                    {"one": "en"},
                )
            state = app._state
            assert state
            app._set_state(None)
            assert len(_of(reports._pending.values(), "utterance.finalized")) == 2
            left = {key: value for key, value in state.participants.items() if key != "speaker"}
            app._set_state(replace(state, participants=left))
            [event] = _of(reports._pending.values(), "utterance.finalized")
            assert event["data"]["participant_id"] == "two"
            assert len(reports._pending) == 3

    _run(check)


@pytest.mark.parametrize("outage", ["hanging", "refused"])
@pytest.mark.parametrize("tts_failed", [False, True])
def test_outage_does_not_touch_interpretation(
    outage: str, tts_failed: bool, caplog: pytest.LogCaptureFixture
) -> None:
    """API 서버가 응답하지 않거나 꺼져 있어도 소리가 나가고 워커는 방에 남는다."""
    played = asyncio.Event()

    async def voice(
        request: TtsRequest, play: Callable[[bytes], None], **options: object
    ) -> TtsResult:
        if tts_failed:
            raise TimeoutError
        return await _voice(request, play, fetch_wav=None, timeout_ms=0)

    async def check() -> None:
        async with _reports() as (reports, api), _call(voice) as (app, _):
            api.hanging = True
            if outage == "refused":
                reports._url = "http://127.0.0.1:1/internal/ai-events"
            app._reports = reports
            with (
                patch.object(quality_reports, "SEND_INTERVAL_SECONDS", 0),
                patch.object(quality_reports, "TIMEOUT_SECONDS", 0.2),
                patch("interpretation.worker._to_playback_rate", return_value=PCM),
            ):
                sending = app._start(reports.run())
                reports.add("r_1", _latency("u_0"), "interpreted", 1575)
                await asyncio.sleep(0.05)  # 첫 요청이 나가 있는 동안 말한다.
                assert outage == "refused" or api.requests
                source = app._tracks.sources["one", "speaker"]
                source.capture_frame.side_effect = lambda _: played.set()
                with caplog.at_level(logging.INFO, "interpretation.latency"):
                    _say(app)
                    await played.wait()
                assert not sending.done()
                event = _of(reports._pending.values(), "quality.recorded")[-1]
                await app.close()
        # 같은 언어를 듣는 두 사람은 한 건이고, 값은 로그와 같다.
        assert len(_of(reports._pending.values(), "quality.recorded")) == 2
        assert len(_of(reports._pending.values(), "utterance.finalized")) == 1
        data = event["data"]
        [line] = [message for message in caplog.messages if message.startswith("latency")]
        cells = [cell.strip() for cell in line.split("|")]
        assert cells[2] == f"{data['source_lang']}->{data['target_lang']}"
        assert cells[4:7] == [str(data["stage_ms"][key]) for key in ("stt", "translation", "tts")]
        assert cells[8:10] == [f"{data['total_ms']}ms", data["result"]]
        assert (data["result"], data["voice"], data["failed_stage"]) == (
            ("original", None, "tts") if tts_failed else ("interpreted", "default", None)
        )

    _run(check)


@pytest.mark.parametrize("clone_failed", [False, True])
def test_records_voice_actually_played(clone_failed: bool) -> None:
    """복제가 실패해 기본 목소리로 바뀌었으면 기본 목소리로 적는다."""
    played = asyncio.Event()

    async def default(
        request: TtsRequest, play: Callable[[bytes], None], **options: object
    ) -> TtsResult:
        return await _voice(request, play, fetch_wav=None, timeout_ms=0)

    async def clone(
        request: TtsRequest, sample: str, emit: Callable[[bytes], None], **options: object
    ) -> None:
        if clone_failed:
            raise ValueError
        emit(PCM)

    async def check() -> None:
        async with _reports() as (reports, api), _call(default) as (app, room):
            app._reports = reports
            state = app._state
            assert state
            speaker = replace(
                state.participants["speaker"], voice_clone_on=True, voice_sample_id="vs"
            )
            app._set_state(replace(state, participants={**state.participants, "speaker": speaker}))
            await asyncio.gather(*app._tasks)
            app._clones._token = TOKEN
            app._clones._check = AsyncMock(return_value=True)
            app._clones._clone = AsyncMock(side_effect=clone)
            app._tracks.sources["one", "speaker"].capture_frame.side_effect = lambda _: played.set()
            _say(app)
            room.name = "r_1"  # 가짜 방의 이름은 JSON으로 보낼 수 없다.
            await played.wait()
            app._clones._clone.assert_awaited_once()
            await app.close()  # 전송 주기가 오기 전에 방이 끝나도 남은 기록을 보낸다.
            [event] = _of(api.saved.values(), "quality.recorded")
            assert event["data"]["voice"] == ("default" if clone_failed else "clone")

    _run(check)


@pytest.mark.parametrize("tts_failed", [False, True])
def test_diagnostic_log_and_record_share_timings(
    tts_failed: bool, caplog: pytest.LogCaptureFixture
) -> None:
    """같은 순간을 두 번 재면 값이 어긋나도록, 진단 로그의 시계를 읽을 때마다 50ms씩 앞당긴다."""
    reads = itertools.count(1)
    clock = SimpleNamespace(monotonic=lambda: time.monotonic() + next(reads) * 0.05)
    played = asyncio.Event()

    async def voice(
        request: TtsRequest, play: Callable[[bytes], None], **options: object
    ) -> TtsResult:
        result = await _voice(request, play, fetch_wav=None, timeout_ms=0)
        if tts_failed:
            return replace(result, sample_rate_hz=None, error_code="TTS_FAILED")
        return result

    async def check() -> None:
        async with _reports() as (reports, _), _call(voice) as (app, room):
            app._reports = reports
            app._tracks.sources["one", "speaker"].capture_frame.side_effect = lambda _: played.set()
            _say(app)
            room.name = "r_1"
            await played.wait()
            [record] = [
                event["data"] for event in _of(reports._pending.values(), "quality.recorded")
            ]
            await app.close()
        logs: dict[str, dict] = {}
        for message in caplog.messages:
            if message.startswith("PP45 "):
                fields = json.loads(message.removeprefix("PP45 "))
                logs.setdefault(fields["event"], fields)
        synthesis, delivery = logs["synthesis"], logs["delivery"]
        ended = synthesis["tts_end_at_ms" if tts_failed else "tts_ready_at_ms"]
        assert record["stage_ms"]["tts"] == ended - synthesis["tts_submit_at_ms"]
        assert record["total_ms"] == delivery["output_attempt_at_ms"]

    with (
        patch("interpretation.diagnostics.time", clock),
        patch("interpretation.worker._to_playback_rate", return_value=PCM),
        caplog.at_level("INFO"),
    ):
        _run(check)
