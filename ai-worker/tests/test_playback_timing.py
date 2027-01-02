"""기기가 답한 시각을 정한 칸에 한 번만 기록하고, 재지 못해도 통역이 그대로인지 검증한다."""

import asyncio
import json
import math
import time
from collections.abc import Callable
from pathlib import Path
from unittest.mock import AsyncMock, Mock

import pytest
from livekit import rtc
from test_worker_recovery import _call, _say, _voice

from interpretation import playback_timing
from interpretation.playback_timing import DeviceClock, PlaybackTiming, worker_version
from interpretation.stages.tts import SpeechStream, TtsRequest, TtsResult

CONTRACTS = Path(__file__).resolve().parents[2] / "contracts" / "internal"
EXAMPLE = json.loads((CONTRACTS / "playback.recorded.json").read_text("utf-8"))["events"][0]
CODES = rtc.RpcError.ErrorCode
KEY = "listener", "speaker"


@pytest.fixture(autouse=True)
def _settle_quickly(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(playback_timing, "SETTLE_SECONDS", 0.01)


def _request(utterance_id: str = "u_1") -> TtsRequest:
    return TtsRequest(utterance_id, "speaker", 1, "en", "글", False, False, None, "default")


class Devices:
    """화자와 청자의 브라우저 대신 답한다. 청자는 요청을 받고 `delay`초 뒤에 첫 소리를 듣는다."""

    def __init__(self, *, listener_clock: float = 0, trip: float = 0.002) -> None:
        self.clocks = {"speaker": -70_000.0, "listener": listener_clock}
        self.trip = trip
        self.delay: float | None = 0.03
        self.speech_end: float | None = None
        self.answer: dict[str, object] = {}
        self.error: Exception | None = None
        # 소리가 끝난 때를 묻는 질문에만 쓴다.
        self.end_answer: dict[str, object] = {}
        self.end_error: Exception | None = None
        # 워커 시계(ms)로 말을 마친 때와 실제로 들린 때. 바쁜 컴퓨터에서도 기록과 비교할 수 있다.
        self.spoken_at = self.first_heard_at = self.last_heard_at = math.nan
        self.records: list[dict] = []
        self.room = Mock(remote_participants=dict.fromkeys(self.clocks))
        self.room.local_participant.perform_rpc = self.perform_rpc
        self.timing = PlaybackTiming(self.room, lambda _, data: self.records.append(data))

    async def perform_rpc(
        self, *, destination_identity: str, method: str, payload: str, **_: object
    ) -> str:
        def now() -> float:
            return time.monotonic() * 1000 + self.clocks[destination_identity]

        await asyncio.sleep(self.trip / 2)
        received = now()
        if method == "speech.end":
            end = self.speech_end
            at = [] if end is None else [end * 1000 + self.clocks["speaker"]]
            answer: dict[str, object] = {"ends_ms": at}
        elif method == "playback.end":
            if self.end_error:
                raise self.end_error
            assert json.loads(payload) == {"track_sid": "TR_1"}
            self.last_heard_at = received - 5 - self.clocks[destination_identity]
            answer = {
                "state": "playing",
                "starts_ms": [],
                "ends_ms": [received - 4000, received - 5],
                "output_clock": True,
                **{
                    # 기기 시계로 지금부터 몇 ms 뒤인지 적는다.
                    name: [received + at for at in value] if name.endswith("_ms") else value
                    for name, value in self.end_answer.items()
                },
            }
        else:
            if self.error:
                raise self.error
            assert json.loads(payload) == {"track_sid": "TR_1"}
            await asyncio.sleep(self.delay or 0)
            heard = now()
            self.first_heard_at = heard - self.clocks[destination_identity]
            answer = {
                "state": "playing",
                "starts_ms": [] if self.delay is None else [received - 4000, heard],
                "output_clock": True,
                "hidden": False,
                "client": "mac-chrome",
                "web_version": "index-Ab12Cd34.js",
                **self.answer,
            }
        answer |= {"received_ms": received, "answered_ms": now()}
        await asyncio.sleep(self.trip / 2)
        return json.dumps(answer)

    async def play(
        self,
        utterance_id: str = "u_1",
        send: Callable | None = None,
        audio: bytes | SpeechStream = b"",
    ) -> None:
        """0.1초 전에 끝난 말을 지금 들려준다."""
        ended_at = time.monotonic() - 0.1
        self.spoken_at = ended_at * 1000
        self.speech_end = ended_at - 0.06
        self.timing.speech_ended(utterance_id, "speaker", "ko", ended_at, forced_end=False)
        await asyncio.sleep(self.trip * 2)
        with self.timing.sending(
            KEY, "TR_1", _request(utterance_id), time.monotonic(), audio, measured=True
        ):
            await (send() if send else asyncio.sleep(0.05))

    async def settle(self) -> None:
        await asyncio.gather(*self.timing._tasks)


def _run(check: Callable) -> None:
    asyncio.run(asyncio.wait_for(check(), 10))


def test_record_matches_contract() -> None:
    async def check() -> None:
        devices = Devices()
        await devices.play()
        await devices.settle()
        [data] = devices.records
        assert data.keys() == EXAMPLE["data"].keys()
        for name, value in EXAMPLE["data"].items():
            # 로컬에서는 배포 폴더가 없어 워커 버전을 모른다.
            assert name == "worker_version" or type(data[name]) is type(value), name

    _run(check)


@pytest.mark.parametrize("listener_clock", [0.0, 5000.0, -5000.0])
def test_clock_difference_does_not_change_delay(listener_clock: float) -> None:
    """기기 시계가 5초 어긋나도 지연의 차이가 표시된 최대 오차보다 작다."""

    async def check() -> None:
        devices = Devices(listener_clock=listener_clock)
        await devices.play()
        await devices.settle()
        [data] = devices.records
        assert data["status"] == "played"
        assert data["device_speech_end_ms"] == pytest.approx(-60, abs=data["clock_error_ms"] + 1)
        heard_ms = devices.first_heard_at - devices.spoken_at
        assert data["first_sound_ms"] == pytest.approx(heard_ms, abs=data["clock_error_ms"] + 1)
        assert data["clock_error_ms"] < 15

    _run(check)


@pytest.mark.parametrize(
    ("change", "status", "reason"),
    [
        ({"answer": {"state": "blocked", "starts_ms": []}}, "not_played", "blocked"),
        ({"answer": {"state": "muted"}}, "not_played", "muted"),
        ({"delay": None}, "not_played", "silent"),
        ({"error": rtc.RpcError(CODES.UNSUPPORTED_METHOD, "")}, "unreported", "unsupported"),
        ({"error": rtc.RpcError(CODES.CONNECTION_TIMEOUT, "")}, "unreported", "timeout"),
        ({"error": rtc.RpcError(CODES.RECIPIENT_DISCONNECTED, "")}, "unreported", "disconnected"),
        ({"error": rtc.RpcError(CODES.APPLICATION_ERROR, "")}, "unreported", "error"),
        ({"answer": {"starts_ms": ["어제"]}}, "unreported", "error"),
    ],
)
def test_missing_sound_is_recorded_without_time(
    change: dict[str, object], status: str, reason: str
) -> None:
    async def check() -> None:
        devices = Devices()
        for name, value in change.items():
            setattr(devices, name, value)
        await devices.play()
        await devices.settle()
        [data] = devices.records
        assert (data["status"], data["reason"], data["first_sound_ms"]) == (status, reason, None)

    _run(check)


def test_untrusted_output_clock_leaves_time_empty() -> None:
    async def check() -> None:
        devices = Devices()
        devices.answer = {"output_clock": False}
        await devices.play()
        await devices.settle()
        assert devices.records[0]["status"] == "played"
        assert devices.records[0]["first_sound_ms"] is None

    _run(check)


def test_listener_who_left_is_disconnected() -> None:
    """서버는 나간 사람에게 보낸 요청을 알리지 않고 버리므로 시간 초과로 끝난다."""

    async def check() -> None:
        devices = Devices()
        devices.error = rtc.RpcError(CODES.CONNECTION_TIMEOUT, "")
        del devices.room.remote_participants["listener"]
        await devices.play()
        await devices.settle()
        assert devices.records[0]["reason"] == "disconnected"

    _run(check)


@pytest.mark.parametrize("listener_clock", [0.0, 5000.0])
def test_last_sound_is_after_sending_ends(listener_clock: float) -> None:
    async def check() -> None:
        devices = Devices(listener_clock=listener_clock)
        await devices.play(send=lambda: asyncio.sleep(0.2))
        await devices.settle()
        [data] = devices.records
        # 0.2초 동안 보내고 물었다. 기기는 그때부터 5ms 전에 끝났다고 답한다.
        assert data["last_sound_ms"] >= data["output_ms"] + 200
        heard_ms = devices.last_heard_at - devices.spoken_at
        assert data["last_sound_ms"] == pytest.approx(heard_ms, abs=data["clock_error_ms"] + 1)
        assert data["last_sound_ms"] > data["first_sound_ms"]

    _run(check)


@pytest.mark.parametrize(
    "change",
    [
        {"end_answer": {"starts_ms": [-2]}},  # 끝난 뒤에 다시 소리가 났다.
        {"end_answer": {"ends_ms": []}},
        {"end_answer": {"ends_ms": [-4000]}},  # 앞말이 끝난 때다.
        {"end_answer": {"ends_ms": [3_600_000]}},
        {"end_answer": {"state": "muted"}},
        {"end_answer": {"output_clock": False}},
        {"end_answer": {"state": None}},
        {"end_error": rtc.RpcError(CODES.UNSUPPORTED_METHOD, "")},  # 첫 소리만 답하는 이전 웹
        {"end_error": RuntimeError("연결 오류")},
    ],
)
def test_unknown_end_keeps_first_sound(change: dict[str, object]) -> None:
    async def check() -> None:
        devices = Devices()
        for name, value in change.items():
            setattr(devices, name, value)
        await devices.play()
        await devices.settle()
        [data] = devices.records
        assert (data["status"], data["last_sound_ms"]) == ("played", None)
        assert data["first_sound_ms"] is not None

    _run(check)


@pytest.mark.parametrize("jump", [0, 5_000])
def test_end_uses_clock_of_first_sound(monkeypatch: pytest.MonkeyPatch, jump: float) -> None:
    monkeypatch.setattr(playback_timing, "CLOCK_LIFETIME_MS", 50)

    async def check() -> None:
        devices = Devices()

        async def worsen() -> None:
            await asyncio.sleep(0.1)
            # 첫 소리 때 잰 표본은 버려졌고, 새 표본은 왕복이 길어 더 부정확하다.
            devices.trip = 0.03
            devices.clocks["listener"] += jump

        await devices.play(send=worsen)
        await devices.settle()
        [data] = devices.records
        assert data["first_sound_ms"] is not None
        if jump:
            # 그사이 기기의 시계가 달라졌다.
            assert data["last_sound_ms"] is None
        else:
            heard_ms = devices.last_heard_at - devices.spoken_at
            assert data["last_sound_ms"] == pytest.approx(heard_ms, abs=data["clock_error_ms"] + 1)

    _run(check)


def test_pause_is_not_the_end_when_next_speech_follows_closely(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(playback_timing, "SETTLE_SECONDS", 0.2)

    async def check() -> None:
        devices = Devices()
        # 물었을 때는 말 중간의 쉼이 마지막 끝이고, 남은 토막은 다음 송출이 시작된 뒤에 들렸다.
        devices.end_answer = {"ends_ms": [-150], "starts_ms": [-60]}
        await devices.play("u_1", send=lambda: asyncio.sleep(0.1))
        await asyncio.sleep(0.1)
        await devices.play("u_2")
        await devices.settle()
        records = {data["utterance_id"]: data for data in devices.records}
        assert records["u_1"]["first_sound_ms"] is not None
        assert records["u_1"]["last_sound_ms"] is None

    _run(check)


def test_speech_cut_by_synthesis_failure_has_no_end() -> None:
    async def check() -> None:
        devices = Devices()
        speech = SpeechStream(b"\0\0")

        async def stop_halfway() -> None:
            await asyncio.sleep(0.1)
            speech.end(failed=True)  # 송출 함수는 오류 없이 끝난다.

        await devices.play(send=stop_halfway, audio=speech)
        await devices.settle()
        [data] = devices.records
        assert (data["status"], data["last_sound_ms"]) == ("played", None)
        assert data["first_sound_ms"] is not None

    _run(check)


def test_listener_who_left_is_recorded_at_once() -> None:
    async def check() -> None:
        devices = Devices()

        async def leave() -> None:
            await asyncio.sleep(0.1)
            del devices.room.remote_participants["listener"]

        await devices.play(send=leave)
        await asyncio.sleep(0)
        await asyncio.sleep(0)
        [data] = devices.records
        assert (data["status"], data["last_sound_ms"]) == ("played", None)
        assert data["first_sound_ms"] is not None

    _run(check)


def test_end_of_next_speech_is_not_credited(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(playback_timing, "SETTLE_SECONDS", 0.5)

    async def check() -> None:
        devices = Devices()
        await devices.play("u_1")
        await asyncio.sleep(0.35)
        await devices.play("u_2")
        await devices.settle()
        records = {data["utterance_id"]: data for data in devices.records}
        # 앞말의 끝을 물었을 때 기기가 아는 마지막 끝은 뒷말의 것이다.
        assert records["u_1"]["first_sound_ms"] is not None
        assert records["u_1"]["last_sound_ms"] is None
        assert records["u_2"]["last_sound_ms"] is not None

    _run(check)


def test_call_end_keeps_speech_already_heard(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(playback_timing, "SETTLE_SECONDS", 5)

    async def check() -> None:
        devices = Devices()
        await devices.play()
        await asyncio.sleep(0.05)
        assert devices.records == []
        await devices.timing.close()
        [data] = devices.records
        assert (data["status"], data["reason"], data["last_sound_ms"]) == ("played", None, None)
        assert data["first_sound_ms"] is not None

    _run(check)


@pytest.mark.parametrize("heard", [True, False])
def test_failed_send_counts_as_not_played_only_when_silent(heard: bool) -> None:
    async def check() -> None:
        devices = Devices()
        devices.delay = 0.03 if heard else None

        async def fail() -> None:
            await asyncio.sleep(0)
            raise asyncio.CancelledError

        with pytest.raises(asyncio.CancelledError):
            await devices.play(send=fail)
        await devices.settle()
        [data] = devices.records
        assert (data["status"], data["reason"]) == (
            ("played", None) if heard else ("not_played", "send_failed")
        )
        assert data["last_sound_ms"] is None

    _run(check)


@pytest.mark.parametrize(
    ("cancelled", "first"), [(True, ("not_played", "send_failed")), (False, ("unmatched", None))]
)
def test_next_sound_is_not_credited_to_unheard_speech(
    cancelled: bool, first: tuple[str, str | None]
) -> None:
    """앞말이 들리기 전에 멈추면 브라우저는 뒷말의 소리를 듣고서야 앞말의 질문에 답한다."""

    async def check() -> None:
        devices = Devices()
        devices.delay = 0.5

        async def send() -> None:
            if cancelled:
                raise asyncio.CancelledError

        if cancelled:
            with pytest.raises(asyncio.CancelledError):
                await devices.play("u_1", send)
        else:
            await devices.play("u_1", send)
        await asyncio.sleep(0.35)
        devices.delay = 0.03
        await devices.play("u_2")
        await devices.settle()
        records = {data["utterance_id"]: data for data in devices.records}
        assert (records["u_1"]["status"], records["u_1"]["reason"]) == first
        assert records["u_1"]["first_sound_ms"] is None
        assert records["u_2"]["status"] == "played"
        assert records["u_2"]["first_sound_ms"] - records["u_2"]["output_ms"] < 100

    _run(check)


@pytest.mark.parametrize("shift", [3_600_000.0, 1e300, -1e300])
def test_impossible_time_from_device_is_not_a_sample(shift: float) -> None:
    async def check() -> None:
        devices = Devices()
        devices.answer = {"starts_ms": [time.monotonic() * 1000 + shift]}
        await devices.play()
        await devices.settle()
        [data] = devices.records
        assert (data["status"], data["first_sound_ms"]) == ("not_played", None)

    _run(check)


@pytest.mark.parametrize(("gap", "expected"), [(0.0, "unmatched"), (0.4, "played")])
def test_closely_following_speech_is_not_matched(gap: float, expected: str) -> None:
    async def check() -> None:
        devices = Devices()
        await devices.play("u_1")
        await asyncio.sleep(gap)
        await devices.play("u_2")
        await devices.settle()
        assert [data["status"] for data in devices.records] == ["played", expected]

    _run(check)


def test_forced_end_is_marked_and_speaker_is_not_asked() -> None:
    async def check() -> None:
        devices = Devices()
        now = time.monotonic()
        devices.speech_end = now
        devices.timing.speech_ended("u_1", "speaker", "ko", now, forced_end=True)
        with devices.timing.sending(KEY, "TR_1", _request(), now, b"", measured=True):
            await asyncio.sleep(0.05)
        await devices.settle()
        [data] = devices.records
        assert data["forced_end"] is True
        assert data["device_speech_end_ms"] is None
        assert "speaker" not in devices.timing._clocks

    _run(check)


def test_call_end_records_waiting_measurements_once() -> None:
    async def check() -> None:
        devices = Devices()
        devices.delay = 5
        await devices.play("u_1")
        with devices.timing.sending(KEY, "TR_1", _request(), time.monotonic(), b"", measured=True):
            pass  # 측정 작업이 시작하기도 전에 통화가 끝난다.
        await devices.timing.close()
        assert [data["reason"] for data in devices.records] == ["closed", "closed"]

    _run(check)


def test_clock_forgets_samples_from_before_sleep() -> None:
    clock = DeviceClock()
    now = time.monotonic() * 1000
    clock.add(now - 10, now + 90, now + 91, now + 1)
    assert clock.best() == (pytest.approx(95), pytest.approx(5))
    clock.add(now, now + 130, now + 130, now + 60)  # 범위가 겹치면 오차가 작은 값을 쓴다.
    assert clock.best() == (pytest.approx(95), pytest.approx(5))
    clock.add(now, now - 2990, now - 2990, now + 20)
    assert clock.best() == (pytest.approx(-3000), pytest.approx(10))
    clock.add(now, now, now + 100, now + 50)  # 답을 미룬 시간이 왕복보다 길 수는 없다.
    assert clock.best() == (pytest.approx(-3000), pytest.approx(10))


@pytest.mark.parametrize(
    "error", [RuntimeError("연결 오류"), rtc.RpcError(CODES.UNSUPPORTED_METHOD, "")]
)
def test_measurement_failure_does_not_stop_interpretation(error: Exception) -> None:
    """답이 오류여도 워커는 방에 남고, 들려준 사람마다 한 줄씩 남는다."""

    async def check() -> None:
        async def voice(
            request: TtsRequest, play: Callable[[bytes], None], **_: object
        ) -> TtsResult:
            return await _voice(request, play, fetch_wav=None, timeout_ms=0)

        async with _call(voice) as (app, room):
            room.local_participant.perform_rpc = AsyncMock(side_effect=error)
            records = Mock()
            app._timing._record = records
            for _ in range(2):
                _say(app)
                await asyncio.gather(*app._interpreting)
                await asyncio.sleep(0.05)
            await asyncio.gather(*app._timing._tasks)
            data = [call.args[1] for call in records.call_args_list]
            assert len(data) == 4
            assert {record["status"] for record in data} == {"unreported"}
            assert len({(r["utterance_id"], r["listener_ref"]) for r in data}) == 4
            assert not {"one", "two", "speaker"} & {r["listener_ref"] for r in data}

    _run(check)


def test_version_comes_from_release_folder(tmp_path: Path) -> None:
    release = tmp_path / "worker-releases" / f"worker-{'ab' * 32}-x1y2z3w4"
    release.mkdir(parents=True)
    (tmp_path / "worker-current").symlink_to(release)
    assert worker_version(tmp_path / "worker-current" / "worker.py") == "ab" * 6
    assert worker_version(tmp_path / "ai-worker" / "worker.py") is None


def test_memory_stays_bounded(monkeypatch: pytest.MonkeyPatch) -> None:
    async def check() -> None:
        monkeypatch.setattr(playback_timing, "MAX_SPEECHES", 2)
        devices = Devices()
        for number in range(5):
            devices.timing.speech_ended(f"u_{number}", "speaker", "ko", 0, forced_end=True)
        assert list(devices.timing._speeches) == ["u_3", "u_4"]

    _run(check)
