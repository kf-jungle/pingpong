"""통역 품질 기록이 빠지거나 겹치지 않고, 전송이 실패해도 통역이 그대로인지 검증한다."""

import asyncio
import itertools
import json
import logging
import time
from collections.abc import AsyncIterator, Callable
from contextlib import asynccontextmanager
from dataclasses import replace
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import aiohttp
import pytest
from aiohttp import web
from aiohttp.test_utils import TestServer
from test_worker_recovery import PCM, _call, _say, _voice

from interpretation import quality_reports
from interpretation.latency import Latency
from interpretation.quality_reports import QualityReports
from interpretation.stages.tts import TtsRequest, TtsResult

EXAMPLE = json.loads(
    (
        Path(__file__).resolve().parents[2] / "contracts" / "internal" / "quality.recorded.json"
    ).read_text()
)["events"][0]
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
                event = list(reports._pending.values())[-1]
                await app.close()
        # 같은 언어를 듣는 두 사람은 한 건이고, 값은 로그와 같다.
        assert len(reports._pending) == 2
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
            [event] = api.saved.values()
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
            [record] = [event["data"] for event in reports._pending.values()]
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
