"""통역음이 청자 기기에서 처음 들린 시각과 화자 기기에서 말이 끝난 시각을 워커 시계로 모은다.

기기마다 시계가 달라 LiveKit RPC로 물을 때마다 시계 차이를 함께 잰다. 통역은 답을 기다리지 않고,
여기서 난 오류는 기록의 이유로만 남는다. 밖으로 새면 워커가 방에서 나가 통역이 멈춘다.
형식은 `docs/api/livekit-audio.md`, 기록의 뜻은 `docs/features/PP-25.md`에 있다.
"""

import asyncio
import json
import logging
import math
import re
import time
import uuid
from collections.abc import Callable, Coroutine, Iterator
from contextlib import contextmanager
from dataclasses import dataclass, field
from pathlib import Path

from livekit import rtc

from interpretation.playout import TrackKey
from interpretation.stages.tts import TtsRequest

logger = logging.getLogger(__name__)

# 아래 시간은 모두 임시값이다. 단위는 ms다.
# 같은 트랙의 앞말이 끝나고 이만큼 지나지 않았으면 어느 말의 소리인지 정하지 않는다.
SEPARATE_MS = 300
# 화자 기기의 말끝은 워커가 추정한 말끝에서 이 범위 안에 있어야 한다.
SPEECH_END_BEFORE_MS = 500
SPEECH_END_AFTER_MS = 100
CLOCK_LIFETIME_MS = 60_000
# 브라우저는 소리가 나지 않으면 3초 뒤에 답한다.
MEASURE_TIMEOUT_SECONDS = 6
SPEECH_END_TIMEOUT_SECONDS = 3
# 권한이 없는 이전 토큰이나 멈춘 탭은 요청을 받았다는 답도 하지 않는다.
MAX_ROUND_TRIP_SECONDS = 2
# 출력 장치가 늦으면 조금 뒤의 시각을 답할 수 있다. 이보다 먼 시각은 기기가 잘못 답한 것이다.
MAX_AHEAD_MS = 1000
PREPARE_DELAY_SECONDS = 1
# 아직 들려주지 못한 말의 말끝을 이만큼만 기억한다.
MAX_SPEECHES = 200

_UNSUPPORTED = {
    rtc.RpcError.ErrorCode.UNSUPPORTED_METHOD,
    rtc.RpcError.ErrorCode.UNSUPPORTED_SERVER,
    rtc.RpcError.ErrorCode.UNSUPPORTED_VERSION,
}
_TIMEOUT = {
    rtc.RpcError.ErrorCode.CONNECTION_TIMEOUT,
    rtc.RpcError.ErrorCode.RESPONSE_TIMEOUT,
}

# 송출을 시작한 시각(`time.monotonic()`)과 기록 한 줄
type Record = Callable[[float, dict[str, object]], None]


def _now() -> float:
    return time.monotonic() * 1000


class DeviceClock:
    """기기 시계가 워커 시계보다 얼마나 앞서는지와, 그 값이 틀릴 수 있는 최대 크기를 안다."""

    def __init__(self) -> None:
        # (잰 때, 시계 차이, 최대 오차)
        self._samples: list[tuple[float, float, float]] = []

    def add(self, sent: float, received: float, answered: float, returned: float) -> None:
        """워커가 보낸 때, 기기가 받은 때와 답한 때, 워커가 받은 때"""
        offset = ((received - sent) + (answered - returned)) / 2
        # 기기가 답을 미룬 시간은 빠지므로 첫 소리를 기다렸다 답해도 된다.
        error = ((returned - sent) - (answered - received)) / 2
        if answered < received or error < 0:
            return  # 시각을 크게 반올림하는 브라우저다. 오차의 크기를 알 수 없다.
        if any(abs(offset - old) > error + old_error for _, old, old_error in self._samples):
            # 기기가 절전에서 깨어났거나 화면을 새로 열어 시계가 달라졌다.
            self._samples.clear()
        self._samples.append((returned, offset, error))

    def best(self) -> tuple[float, float] | None:
        """(시계 차이, 최대 오차). 최근에 잰 값이 없으면 `None`이다."""
        oldest = _now() - CLOCK_LIFETIME_MS
        self._samples = [sample for sample in self._samples if sample[0] >= oldest]
        if not self._samples:
            return None
        _, offset, error = min(self._samples, key=lambda sample: sample[2])
        return offset, error


@dataclass
class _Speech:
    """한 발화의 말끝. 듣는 사람이 여럿이면 함께 쓴다."""

    # 워커가 추정한 말끝. 기록의 시각은 모두 이때를 0으로 둔다.
    ended_at: float
    endpoint_ms: int
    source_lang: str
    forced_end: bool
    # 화자 기기의 (말끝, 최대 오차). 답하지 않으면 둘 다 `None`이다.
    device: asyncio.Task[tuple[float | None, float | None]] | None


@dataclass(eq=False)
class _Measurement:
    """발화 하나를 청자 한 명에게 들려준 일. 끝까지 정확히 한 줄만 기록한다."""

    key: TrackKey
    request: TtsRequest
    speech: _Speech
    output_at: float
    # 앞말의 소리가 아직 기기에 남아 있을 수 있다.
    follows_closely: bool
    # 같은 트랙에서 다음 송출을 시작한 시각. 그 뒤에 난 소리는 이 말의 것이 아니다.
    next_output_at: float = math.inf
    failed: bool = False
    fields: dict[str, object] = field(default_factory=dict)


class PlaybackTiming:
    def __init__(self, room: rtc.Room, record: Record) -> None:
        self._room = room
        self._record = record
        self._clocks: dict[str, DeviceClock] = {}
        self._speeches: dict[str, _Speech] = {}
        # 트랙마다 마지막 송출이 끝난 시각. 보내는 중이면 무한대다.
        self._sent_at: dict[TrackKey, float] = {}
        # 참여자 ID를 기록하지 않으려고 통화마다 새로 만드는 값
        self._listener_refs: dict[str, str] = {}
        self._open: set[_Measurement] = set()
        self._tasks: set[asyncio.Task[object]] = set()
        self._version = worker_version()

    def prepare(self, listener_id: str) -> None:
        """마이크를 끈 청자는 첫 답을 보낼 때 연결을 새로 만들어 늦는다. 첫 통역 전에 겪게 한다."""

        async def ask() -> None:
            # 방금 들어온 브라우저는 아직 워커를 참여자로 알지 못해 요청을 거절한다(로컬 실측).
            await asyncio.sleep(PREPARE_DELAY_SECONDS)
            await self._ask_speech_end(listener_id, None)

        self._start(ask())

    def speech_ended(
        self,
        utterance_id: str,
        speaker_id: str,
        source_lang: str,
        ended_at: float,
        *,
        forced_end: bool,
    ) -> None:
        """말끝을 판정한 순간에 부른다. 중간에 끊은 말에는 말끝이 없어 묻지 않는다."""
        if len(self._speeches) >= MAX_SPEECHES:
            del self._speeches[next(iter(self._speeches))]
        ended_ms = ended_at * 1000
        self._speeches[utterance_id] = _Speech(
            ended_ms,
            max(0, round(_now() - ended_ms)),
            source_lang,
            forced_end,
            None if forced_end else self._start(self._ask_speech_end(speaker_id, ended_ms)),
        )

    @contextmanager
    def sending(
        self,
        key: TrackKey,
        track_sid: str | None,
        request: TtsRequest,
        output_at: float,
        *,
        measured: bool,
    ) -> Iterator[None]:
        """송출하는 동안 연다. 원음은 재지 않지만 뒷말과 섞이지 않게 끝난 때는 기억한다."""
        measurement = None
        started = output_at * 1000
        speech = self._speeches.get(request.utterance_id)
        for earlier in self._open:
            if earlier.key == key:
                earlier.next_output_at = min(earlier.next_output_at, started)
        if measured and speech:
            measurement = _Measurement(
                key,
                request,
                speech,
                started,
                started - self._sent_at.get(key, -math.inf) < SEPARATE_MS,
            )
            self._open.add(measurement)
            self._start(self._measure(measurement, track_sid))
        self._sent_at[key] = math.inf
        try:
            yield
        except BaseException:  # 취소도 송출 실패로 센다.
            if measurement:
                measurement.failed = True
            raise
        finally:
            self._sent_at[key] = _now()

    async def close(self) -> None:
        for task in self._tasks:
            task.cancel()
        await asyncio.gather(*self._tasks, return_exceptions=True)
        for measurement in list(self._open):
            self._finish(measurement, "unreported", "closed")

    def _start[T](self, work: Coroutine[None, None, T]) -> asyncio.Task[T]:
        task = asyncio.create_task(work)
        self._tasks.add(task)
        task.add_done_callback(self._tasks.discard)
        return task

    async def _ask(
        self, identity: str, method: str, question: dict[str, object], wait: float
    ) -> dict[str, object]:
        sent = _now()
        # SDK의 제한 시간이 어긋나도 작업이 통화 끝까지 남지 않게 한 번 더 막는다.
        async with asyncio.timeout(wait + 1):
            payload = await self._room.local_participant.perform_rpc(
                destination_identity=identity,
                method=method,
                payload=json.dumps(question),
                response_timeout=wait,
                max_round_trip_latency=MAX_ROUND_TRIP_SECONDS,
            )
        returned = _now()
        answer = json.loads(payload)
        self._clocks.setdefault(identity, DeviceClock()).add(
            sent, _number(answer["received_ms"]), _number(answer["answered_ms"]), returned
        )
        return answer

    def _clock(self, identity: str) -> tuple[float, float] | None:
        clock = self._clocks.get(identity)
        return clock.best() if clock else None

    async def _ask_speech_end(
        self, identity: str, ended_at: float | None
    ) -> tuple[float | None, float | None]:
        try:
            answer = await self._ask(identity, "speech.end", {}, SPEECH_END_TIMEOUT_SECONDS)
            ends = [_number(at) for at in answer["ends_ms"]]
        except Exception as error:  # noqa: BLE001 - 말끝을 몰라도 통역과 나머지 측정은 그대로 한다.
            self._warn_unexpected(error)
            return None, None
        clock = self._clock(identity)
        if not clock or ended_at is None:
            return None, None
        offset, clock_error = clock
        near = [
            at - offset
            for at in ends
            if -SPEECH_END_BEFORE_MS <= at - offset - ended_at <= SPEECH_END_AFTER_MS
        ]
        return min(near, key=lambda at: abs(at - ended_at), default=None), clock_error

    async def _measure(self, measurement: _Measurement, track_sid: str | None) -> None:
        listener_id, _ = measurement.key
        try:
            answer = await self._ask(
                listener_id, "playback.measure", {"track_sid": track_sid}, MEASURE_TIMEOUT_SECONDS
            )
            starts = [_number(at) for at in answer["starts_ms"]]
            measurement.fields.update(
                hidden=answer["hidden"] is True,
                client=_text(answer["client"]),
                web_version=_text(answer["web_version"]),
            )
            state = answer["state"]
            output_clock = answer["output_clock"] is True
        except Exception as error:  # noqa: BLE001 - 답하지 못한 이유만 남긴다.
            self._warn_unexpected(error)
            reason = self._failure(error, listener_id)
            if measurement.failed and reason == "error":
                # 통역을 꺼서 트랙을 거두면 브라우저도 재던 것을 멈추고 오류로 답한다.
                self._finish(measurement, "not_played", "send_failed")
            else:
                self._finish(measurement, "unreported", reason)
            return
        if state != "playing":
            self._finish(measurement, "not_played", "blocked" if state == "blocked" else "muted")
            return

        speech = measurement.speech
        device_end, speaker_error = await speech.device if speech.device else (None, None)
        if device_end is not None:
            measurement.fields["device_speech_end_ms"] = round(device_end - speech.ended_at)
        # 시계 차이를 모르면 소리가 났는지만 알고, 언제였는지는 비워 둔다.
        clock = self._clock(listener_id)
        heard = own = starts
        if clock:
            offset, listener_error = clock
            earliest = measurement.output_at - listener_error
            latest = _now() + MAX_AHEAD_MS
            heard = [at - offset for at in starts if earliest <= at - offset <= latest]
            # 들리기 전에 멈춘 말은 뒷말의 소리를 듣고서야 답이 온다.
            own = [at for at in heard if at < measurement.next_output_at - listener_error]
        if not own and measurement.failed:
            self._finish(measurement, "not_played", "send_failed")
        elif measurement.follows_closely or (heard and not own):
            # 앞말과 이어져 조용한 틈이 없으면 소리가 시작된 때도 없다.
            self._finish(measurement, "unmatched")
        elif not heard:
            self._finish(measurement, "not_played", "silent")
        else:
            if clock:
                measurement.fields["clock_error_ms"] = math.ceil(
                    listener_error + (speaker_error or 0)
                )
                if output_clock:
                    measurement.fields["first_sound_ms"] = round(min(own) - speech.ended_at)
            self._finish(measurement, "played")

    def _failure(self, error: Exception, identity: str) -> str:
        # 서버는 나간 사람에게 보낸 요청을 알리지 않고 버려 시간 초과와 구분되지 않는다.
        if identity not in self._room.remote_participants:
            return "disconnected"
        if isinstance(error, TimeoutError):
            return "timeout"
        if not isinstance(error, rtc.RpcError):
            return "error"
        if error.code in _UNSUPPORTED:
            return "unsupported"
        if error.code in _TIMEOUT:
            return "timeout"
        if error.code == rtc.RpcError.ErrorCode.RECIPIENT_DISCONNECTED:
            return "disconnected"
        return "error"

    def _warn_unexpected(self, error: Exception) -> None:
        # 오류 메시지에는 기기가 보낸 값이 섞일 수 있어 종류만 남긴다.
        if not isinstance(error, rtc.RpcError | TimeoutError):
            logger.warning("재생 시각을 재지 못했습니다: %s", type(error).__name__)

    def _finish(self, measurement: _Measurement, status: str, reason: str | None = None) -> None:
        self._open.discard(measurement)
        speech = measurement.speech
        self._record(
            measurement.output_at / 1000,
            {
                "utterance_id": measurement.request.utterance_id,
                "listener_ref": self._listener_refs.setdefault(
                    measurement.key[0], uuid.uuid4().hex
                ),
                "source_lang": speech.source_lang,
                "target_lang": measurement.request.target_lang,
                "status": status,
                "reason": reason,
                "device_speech_end_ms": None,
                "endpoint_ms": speech.endpoint_ms,
                "output_ms": max(0, round(measurement.output_at - speech.ended_at)),
                "first_sound_ms": None,
                "clock_error_ms": None,
                "forced_end": speech.forced_end,
                "hidden": None,
                "client": None,
                "web_version": None,
                "worker_version": self._version,
                **measurement.fields,
            },
        )


def _number(value: object) -> float:
    if isinstance(value, bool) or not isinstance(value, int | float) or not math.isfinite(value):
        raise ValueError("기기가 보낸 시각이 숫자가 아닙니다.")
    return value


def _text(value: object) -> str | None:
    return value[:100] if isinstance(value, str) else None


def worker_version(path: Path = Path(__file__)) -> str | None:
    """배포 폴더 이름에 든 식별값의 앞 12자. 로컬에서는 `None`이다."""
    for part in path.resolve().parts:
        if found := re.fullmatch(r"worker-([0-9a-f]{64})-.+", part):
            return found[1][:12]
    return None
