"""확정 번역 한 건을 합성해 발화 시작 때의 청자에게 순서대로 전달한다."""

import asyncio
import uuid
from collections import deque
from collections.abc import Awaitable, Callable, Set
from dataclasses import dataclass, field, replace
from math import isfinite
from time import monotonic
from typing import Protocol
from weakref import WeakKeyDictionary

from interpretation import diagnostics
from interpretation.playout import SAMPLE_RATE_HZ, speed_up_speech
from interpretation.room_snapshot import RoomSnapshot
from interpretation.stages.translation import TranslationResult
from interpretation.stages.tts import (
    PLAYABLE_BYTES,
    SpeechStream,
    TtsRequest,
    TtsResult,
    build_tts_request,
    lift_limit,
)

_MAX_SKIP_MARKERS = 512
_CATCH_UP_SECONDS = 0.5
_HEAVY_BACKLOG_SECONDS = 3.0
# 받은 소리를 다 들려주고도 이 시간 동안 뒷부분이 오지 않으면 합성이 끊긴 것으로 본다.
# 합성 서버는 2초 분량씩 묶어 보내므로 조각 사이의 간격으로 판단하지 않는다.
_STALL_SECONDS = 2.0


def priority_key(is_urgent: bool, sequence: int, segment_seq: int = 0) -> tuple[int, int, int]:
    """같은 화자의 앞말을 보호한 뒤, 남은 후보를 긴급도·발화·구간 순으로 비교한다."""
    return (0 if is_urgent else 1, sequence, segment_seq)


class Synthesizer(Protocol):
    """복제 실패 시 제한 시간 안에서 기본음으로 대체하는 일까지 합성기가 맡는다.

    play는 재생을 시작할 만큼 모이면 참을 돌려준다. timeout_ms는 그때까지의 제한이다.
    """

    async def __call__(
        self, request: TtsRequest, play: Callable[[bytes], bool], *, timeout_ms: int
    ) -> TtsResult: ...


class ReadyIds(Protocol):
    async def __call__(
        self, participant_id: str, sample_id: str, *, timeout_ms: int
    ) -> Set[str]: ...


# 합성이 끝난 음성은 bytes로, 아직 뒷부분을 만드는 음성은 SpeechStream으로 넘긴다.
type Sink = Callable[[str, TtsRequest, bytes | SpeechStream], Awaitable[None]]
type Completion = Callable[[TtsRequest, TtsResult], None]


@dataclass(frozen=True, kw_only=True)
class OriginalAudio:
    """워커가 허가한 24 kHz 모노 PCM16 원음. 마감은 monotonic() 기준 초다.

    allowed는 화자 권한·재실, 비공개 여부와 청자별 원음 전달 권한을 확인한다.
    이미 원음을 들었거나 확인할 수 없으면 송출하지 않는다.
    """

    utterance_id: str
    participant_id: str
    pcm: bytes = field(repr=False)
    play_before: float
    allowed: Callable[[str], bool]
    already_heard: Callable[[str], bool]
    sink: Sink

    def permits(self, listener_id: str, request: TtsRequest) -> bool:
        if (
            self.utterance_id != request.utterance_id
            or self.participant_id != request.participant_id
            or not isinstance(self.pcm, bytes)
            or not self.pcm
            or len(self.pcm) % 2
            or not isinstance(self.play_before, (float, int))
            or not isfinite(self.play_before)
        ):
            return False
        try:
            return (
                self.allowed(listener_id) is True
                and self.already_heard(listener_id) is False
                and monotonic() < self.play_before
            )
        except Exception:  # noqa: BLE001 - 워커의 권한 확인 실패 시 원음 전달을 차단한다.
            return False


@dataclass(frozen=True)
class _Clip:
    request: TtsRequest
    pcm: bytes | SpeechStream = field(repr=False)
    original: OriginalAudio | None = None
    # 재생하기 전에 복제가 철회되거나 재생 도중에 합성이 끊기면 대신 들려줄 원음
    fallback: OriginalAudio | None = None
    ready_at: float = field(default_factory=lambda: monotonic())
    origin: float = field(default_factory=diagnostics.origin, compare=False)


class _Listener:
    def __init__(
        self, listener_id: str, language: str, next_sequence: int, sink: Sink, wait_ms: int
    ) -> None:
        self.listener_id = listener_id
        self.listener_ref = uuid.uuid4().hex
        self.languages: dict[int, str | None] = {next_sequence: language}
        self.skipped_through = next_sequence - 1
        self.next_sequence = next_sequence
        self.sink = sink
        self.wait_seconds = wait_ms / 1000
        self.pending: dict[int, _Clip] = {}
        self.reserved: dict[int, str] = {}
        self.unassigned: WeakKeyDictionary[UtteranceStart, int] = WeakKeyDictionary()
        self.skipped: set[int] = set()
        self.failed = False
        self.changed = asyncio.Event()
        self.playing: dict[str, tuple[_Clip, asyncio.Task[None]]] = {}
        # playing에 등록된 뒤에도 배속 변환 중이면 아직 송출 전이다.
        self.started: set[int] = set()
        self._skip_fallback: set[int] = set()
        self.task: asyncio.Task[None] | None = None

    def set_language(self, sequence: int, language: str | None) -> None:
        # 완료되지 않은 번역은 발화 시작 당시의 언어로 수신한다.
        start = max(n for n in self.languages if n <= self.next_sequence)
        self.languages = {n: lang for n, lang in self.languages.items() if n >= start}
        last = max(self.languages)
        if self.languages[last] != language:
            self.languages[sequence] = language
            # 발화 없이 설정만 반복되는 경우에도 과거 변경을 무한히 쌓지 않는다.
            # 시작 상태를 받은 발화는 이 표와 무관하게 수신 언어를 결정한다.
            if len(self.languages) > _MAX_SKIP_MARKERS:
                del self.languages[sorted(self.languages)[1]]
            self.changed.set()

    def _advance_skips(self) -> None:
        while True:
            if self.next_sequence in self.skipped:
                self.skipped.remove(self.next_sequence)
                self.next_sequence += 1
                continue
            if self.next_sequence in self.pending or self.next_sequence in self.reserved:
                return
            start = max(n for n in self.languages if n <= self.next_sequence)
            # 번호는 말끝에 정해진다. 끄기 전 시작한 발화가 아직 번역 중이면
            # 일반적인 번호 누락과 동일하게 첫 준비 음성의 대기 상한을 적용한다.
            if self.languages[start] is not None or any(
                boundary <= self.next_sequence for boundary in self.unassigned.values()
            ):
                return
            # 통역 OFF 구간은 워커가 submit과 skip을 모두 생략할 수 있다.
            resume = min((n for n in self.languages if n > self.next_sequence), default=None)
            if resume is None:
                return
            # 말끝 번호가 OFF 구간에 있어도 설정 변경 전에 시작한 발화는 유지한다.
            self.next_sequence = min(
                resume,
                min(self.pending, default=resume),
                min((n for n in self.reserved if n >= self.next_sequence), default=resume),
            )
            self.skipped = {n for n in self.skipped if n >= self.next_sequence}

    def listens_to(self, sequence: int, language: str) -> bool:
        if not self.accepts(sequence):
            return False
        return self.languages[max(n for n in self.languages if n <= sequence)] == language

    def accepts(self, sequence: int) -> bool:
        return (
            sequence >= self.next_sequence
            and sequence > self.skipped_through
            and sequence not in self.pending
            and sequence not in self.skipped
        )

    def put(self, sequence: int, clip: _Clip | None) -> None:
        self.reserved.pop(sequence, None)
        if not self.accepts(sequence):
            return
        if clip is None:
            self.skipped.add(sequence)
            # 표식이 넘치면 가장 오래된 구간을 닫아 취소된 번호의 재전송도 거부한다.
            if len(self.skipped) > _MAX_SKIP_MARKERS:
                self.skipped_through = min(self.skipped)
                self.skipped.remove(self.skipped_through)
        else:
            self.pending[sequence] = clip
        self.changed.set()
        if self.task is None or self.task.done():
            self.task = asyncio.create_task(self._run())

    def cancel(self, matches: Callable[[_Clip], bool], *, pending_only: bool = False) -> None:
        for number, clip in list(self.pending.items()):
            if matches(clip):
                del self.pending[number]
                self.put(number, None)
        for clip, task in self.playing.values():
            if not matches(clip):
                continue
            if pending_only and clip.request.sequence in self.started:
                # 진행 중인 통역은 유지하되 이후 실패해도 원음을 다시 시작하지 않는다.
                self._skip_fallback.add(clip.request.sequence)
            else:
                task.cancel()

    def stop(self) -> None:
        self.pending.clear()
        self.reserved.clear()
        self.skipped.clear()
        for _, task in self.playing.values():
            task.cancel()
        self.changed.set()

    def _next_ready(self) -> int | None:
        # 같은 화자의 앞말이 합성·재생 중이면 그 화자만 기다린다. 아직 화자를
        # 모르는 번호는 순서를 뒤집지 않도록 기존 누락 번호 대기 규칙을 따른다.
        busy = set(self.playing)
        best: tuple[int, int, int] | None = None
        number = self.next_sequence
        while True:
            if number in self.reserved:
                busy.add(self.reserved[number])
            elif clip := self.pending.get(number):
                speaker = clip.request.participant_id
                # 실패한 말을 대신 보내는 원음끼리는 기존 순서와 권한 확인 시점을 유지한다.
                if clip.original and any(item.original for item, _ in self.playing.values()):
                    busy.add(speaker)
                if speaker not in busy:
                    # 앞의 일반 발화를 보류해도 같은 화자의 뒤 긴급 발화는 앞지르지 않는다.
                    busy.add(speaker)
                    rank = priority_key(clip.request.is_urgent and clip.original is None, number)
                    if best is None or rank < best:
                        best = rank
                    if rank[0] == 0:
                        return number
            elif number not in self.skipped:
                return best[1] if best is not None else None
            number += 1

    async def _send(self, clip: _Clip) -> None:
        with diagnostics.recording(
            "delivery",
            clip.request.utterance_id,
            clip.origin,
            listener_ref=self.listener_ref,
            target_lang=clip.request.target_lang,
            enqueued_at_ms=round((clip.ready_at - clip.origin) * 1000),
            queue_depth=len(self.pending),
        ) as trace:
            trace.mark("dequeued_at_ms")
            try:
                await self._send_clip(clip)
            finally:
                self.started.discard(clip.request.sequence)
                self._skip_fallback.discard(clip.request.sequence)
            trace.fields.setdefault(
                "outcome",
                "accepted" if "first_frame_accepted_at_ms" in trace.fields else "unconfirmed",
            )

    async def _send_clip(self, clip: _Clip) -> None:
        request = clip.request
        if clip.original is not None:
            if clip.original.permits(self.listener_id, request):
                self.started.add(request.sequence)
                await clip.original.sink(self.listener_id, request, clip.pcm)
            return
        # 밀린 말은 버리지 않고 음높이를 유지한 채 따라잡는다.
        pcm = clip.pcm
        if isinstance(pcm, SpeechStream):
            if pcm.failed or not pcm.ended:
                await self._send_stream(clip, pcm)
                return
            pcm = bytes(pcm.pcm)
        waited = monotonic() - clip.ready_at
        # 같은 화자의 다음 문장이 이미 준비됐다면 이번 문장의 길이도 대기에 포함한다.
        queued = any(
            item.request.participant_id == request.participant_id for item in self.pending.values()
        )
        if not (request.is_urgent or request.is_cancel):
            if waited >= _HEAVY_BACKLOG_SECONDS or (
                queued and len(pcm) / (2 * SAMPLE_RATE_HZ) >= _HEAVY_BACKLOG_SECONDS
            ):
                pcm = await asyncio.to_thread(speed_up_speech, pcm, 1.35)
            elif queued and waited >= _CATCH_UP_SECONDS:
                pcm = await asyncio.to_thread(speed_up_speech, pcm, 1.15)
        self.started.add(request.sequence)
        await self.sink(self.listener_id, request, pcm)

    async def _send_stream(self, clip: _Clip, speech: SpeechStream) -> None:
        original = clip.fallback
        # 차례가 왔을 때 이미 합성에 실패했으면 잘린 통역음을 들려주지 않고 원음만 보낸다.
        if not speech.failed:
            self.started.add(clip.request.sequence)
            await self.sink(self.listener_id, clip.request, speech)
            if not speech.failed or clip.request.sequence in self._skip_fallback:
                return
            # 앞부분만 들은 문장은 원음으로 처음부터 다시 들려준다. 방금까지 듣던 말이므로
            # 오래된 원음을 막는 마감은 적용하지 않는다.
            if original:
                original = replace(original, play_before=float(monotonic() + 1))
        if original and original.permits(self.listener_id, clip.request):
            self.started.add(clip.request.sequence)
            await original.sink(self.listener_id, clip.request, original.pcm)

    def _finished(self, task: asyncio.Task[None]) -> None:
        if not task.cancelled() and task.exception() is not None:
            self.failed = True
        self.changed.set()

    async def _run(self) -> None:
        while self.pending or self.skipped or self.playing:
            self.changed.clear()
            self.playing = {key: item for key, item in self.playing.items() if not item[1].done()}
            if self.next_sequence <= self.skipped_through:
                # 이미 준비된 음성은 표식 정리와 관계없이 보낸다.
                end = self.skipped_through + 1
                self.next_sequence = min(end, min(self.pending, default=end))
            self._advance_skips()
            if not self.pending:
                if not self.playing:
                    return
                await self.changed.wait()
                continue
            number = self._next_ready()
            if number is None:
                if self.next_sequence in self.pending or self.next_sequence in self.reserved:
                    await self.changed.wait()
                    continue
                # 먼저 준비된 음성의 대기 기한을 뒤의 결과나 skip으로 늘리지 않는다.
                oldest = min(clip.ready_at for clip in self.pending.values())
                remaining = oldest + self.wait_seconds - monotonic()
                if remaining > 0:
                    try:
                        async with asyncio.timeout(remaining):
                            await self.changed.wait()
                        continue
                    except TimeoutError:
                        # 같은 시점에 도착하거나 취소된 발화가 있는지 다시 본다.
                        continue
                self.next_sequence = min(
                    n for n in self.pending.keys() | self.reserved.keys() if n >= self.next_sequence
                )
                self.skipped = {n for n in self.skipped if n > self.next_sequence}
                continue
            clip = self.pending.pop(number)
            if not isinstance(clip.pcm, SpeechStream):
                clip = replace(clip, fallback=None)
            if number == self.next_sequence:
                self.next_sequence += 1
            else:
                self.put(number, None)  # 다른 화자보다 먼저 보낸 번호는 중복 재생하지 않는다.
            task = asyncio.create_task(self._send(clip))
            self.playing[clip.request.participant_id] = clip, task
            task.add_done_callback(self._finished)


def _available(speaker: dict | None) -> bool:
    return bool(speaker) and speaker.get("ai_processing_consent", True) is True


def _allowed(request: TtsRequest, snapshot: RoomSnapshot) -> bool:
    speaker = snapshot.participants.get(request.participant_id)
    if not _available(speaker):
        return False
    return request.voice_sample_id is None or (
        speaker["voice_clone_on"] is True
        and speaker.get("voice_sample_id") == request.voice_sample_id
    )


@dataclass(frozen=True)
class _Session:
    first_sequence: int
    version: int


@dataclass(frozen=True, eq=False)
class UtteranceStart:
    snapshot: RoomSnapshot
    sessions: dict[str, _Session]


@dataclass
class _Job:
    request: TtsRequest
    listeners: list[_Listener]
    task: asyncio.Task[tuple[TtsRequest, TtsResult, bytes]]
    started: float
    done: asyncio.Event = field(default_factory=asyncio.Event)
    # 재생을 시작할 만큼 모인 뒤에만 있다. 결과의 소요 시간은 그때까지다.
    speech: SpeechStream | None = None
    ready: TtsResult | None = None
    # 청자의 대기열에 넣었는지. 준비된 직후에는 아직 넣기 전일 수 있다.
    announced: bool = False


class RoomPlayback:
    """방마다 하나를 만든다. sink는 청자 한 명에게도 여러 화자의 음성을 동시에 받을 수 있다.

    워커가 언어마다 submit 또는 skip을 한 번 호출한다. next_sequence는 이 세션에서
    들을 첫 번호다. 첫 합성 결과가 두 번째 발화여도 첫 번째 발화를 기다린다.
    """

    def __init__(
        self,
        snapshot: RoomSnapshot,
        synthesize: Synthesizer,
        sink: Sink,
        *,
        timeout_ms: int,
        max_wait_ms: int,
        next_sequence: int = 1,
        on_synthesized: Completion | None = None,
        default_voice_for_number: Callable[[int], str] | None = None,
        ready_ids: ReadyIds | None = None,
    ) -> None:
        if timeout_ms <= 0 or max_wait_ms < 0 or next_sequence < 1:
            raise ValueError("합성 시간, 대기 시간 또는 시작 번호가 잘못됐습니다.")
        self._snapshot = snapshot
        self._synthesize = synthesize
        self._sink = sink
        self._timeout_ms = timeout_ms
        self._max_wait_ms = max_wait_ms
        self._on_synthesized = on_synthesized
        self._default_voice_for_number = default_voice_for_number
        self._ready_ids = ready_ids
        self._sessions = {
            key: _Session(next_sequence, snapshot.version) for key in snapshot.participants
        }
        self._retired: set[asyncio.Task] = set()
        self._replacements: set[asyncio.Task[TtsResult | None]] = set()
        self._listeners: dict[str, _Listener] = {}
        self._jobs: dict[tuple[int, str], _Job] = {}
        self._ready_to_render: list[tuple[TtsRequest, asyncio.Future[None]]] = []
        self._closed = False
        self._output_failed = False
        self._add_listeners(snapshot, next_sequence)

    def _add_listeners(self, snapshot: RoomSnapshot, next_sequence: int) -> None:
        for key, person in snapshot.participants.items():
            if key not in self._listeners and person["interpretation_on"] is True:
                self._listeners[key] = _Listener(
                    key, person["listen_lang"], next_sequence, self._sink, self._max_wait_ms
                )

    def _check_room(self, snapshot: RoomSnapshot) -> None:
        if self._closed or snapshot.room_id != self._snapshot.room_id:
            raise ValueError("종료됐거나 다른 방입니다.")

    def capture(self, snapshot: RoomSnapshot) -> UtteranceStart:
        """말을 시작할 때 호출한다. 동일한 방 버전으로 재접속해도 세션을 구분한다."""
        self._check_room(snapshot)
        people = {key: dict(person) for key, person in snapshot.participants.items()}
        start = UtteranceStart(replace(snapshot, participants=people), self._sessions)
        for key, listener in self._listeners.items():
            if people.get(key, {}).get("interpretation_on") is True:
                listener.unassigned[start] = max(listener.languages)
        return start

    async def update(
        self, snapshot: RoomSnapshot, *, next_sequence: int, reconnected: Set[str] = frozenset()
    ) -> None:
        """수신 언어와 통역 설정은 다음 발화부터 적용하고 퇴장, 재접속 시 이전 대기열은 버린다."""
        self._check_room(snapshot)
        if snapshot.version < self._snapshot.version or next_sequence < 1:
            raise ValueError("이전 방 상태이거나 시작 번호가 잘못됐습니다.")
        self._sessions = {
            key: _Session(next_sequence, snapshot.version)
            if key in reconnected or key not in self._sessions
            else self._sessions[key]
            for key in snapshot.participants
        }
        self._snapshot = snapshot
        stopped = []
        for key, listener in list(self._listeners.items()):
            person = snapshot.participants.get(key)
            if key in reconnected or not person:
                del self._listeners[key]
                self._output_failed |= listener.failed
                listener.stop()
                if listener.task:
                    stopped.append(listener.task)
            else:
                language = person["listen_lang"] if person["interpretation_on"] is True else None
                listener.set_language(next_sequence, language)
        self._cancel(
            lambda request: not _available(snapshot.participants.get(request.participant_id)),
            reconnected=reconnected,
        )
        self._refresh_clones(snapshot, reconnected)
        self._add_listeners(snapshot, next_sequence)
        if stopped:
            await asyncio.gather(*stopped, return_exceptions=True)

    def revoke_clones(self, speakers: Set[str]) -> None:
        """트랙이 준비될 때까지 청자와 언어는 유지하되 복제 권한은 바로 회수한다."""
        people = self._snapshot.participants.copy()
        for key in speakers:
            people[key] = dict(people[key], voice_clone_on=False, voice_sample_id=None)
        self._snapshot = replace(self._snapshot, participants=people)
        self._refresh_clones(self._snapshot, frozenset())

    def _refresh_clones(self, snapshot: RoomSnapshot, reconnected: Set[str]) -> None:
        revoked = [
            (key, job)
            for key, job in self._jobs.items()
            if job.announced and job.listeners and not _allowed(job.request, snapshot)
        ]
        for key, _ in revoked:
            del self._jobs[key]  # 같은 번호로 기본음을 다시 합성할 수 있게 비운다.
        self._replace_queued_clones(snapshot, reconnected)
        for _, job in revoked:
            job.listeners.clear()
            self._retire(job)
        for job in self._jobs.values():
            if job.listeners and not _allowed(job.request, snapshot):
                # 복제만 철회되면 원래의 기한 안에서 기본음으로 전환한다.
                # 이전 합성기가 취소를 무시해도 그 결과는 더 이상 기다리지 않는다.
                self._retire(job)
                job.speech = job.ready = None
                job.request = replace(job.request, voice_sample_id=None)
                job.task = asyncio.create_task(self._render(job.request, job.started))
                job.task.add_done_callback(lambda _, event=job.done: event.set())

    def _replace_queued_clones(self, snapshot: RoomSnapshot, reconnected: Set[str]) -> None:
        # 청자마다 재생 위치가 다르다. 아직 재생하지 않은 청자끼리만 기본음을 공유한다.
        replacements: dict[
            tuple[int, str], tuple[TtsRequest, OriginalAudio | None, list[_Listener]]
        ] = {}
        for listener in self._listeners.values():
            for sequence, clip in list(listener.pending.items()):
                request = clip.request
                if request.participant_id in reconnected and clip.fallback:
                    listener.pending[sequence] = clip = replace(clip, fallback=None)
                if _allowed(request, snapshot):
                    continue
                del listener.pending[sequence]
                listener.changed.set()
                key = (sequence, request.target_lang)
                if key not in replacements:
                    replacements[key] = (replace(request, voice_sample_id=None), clip.fallback, [])
                replacements[key][2].append(listener)
            # 이미 시작한 복제음은 중단하되 같은 문장을 처음부터 반복하지 않는다.
            listener.cancel(lambda clip: not _allowed(clip.request, snapshot))

        for request, original, listeners in replacements.values():
            job = self._start(request, listeners)
            task = asyncio.create_task(self._finish(job, original, replacement=True))
            self._replacements.add(task)
            task.add_done_callback(self._replacement_done)

    def _replacement_done(self, task: asyncio.Task[TtsResult | None]) -> None:
        self._replacements.discard(task)
        if not task.cancelled() and task.exception() is not None:
            self._output_failed = True

    def _retire(self, job: _Job) -> None:
        self._retired.add(job.task)
        job.task.add_done_callback(self._retired.discard)
        job.task.cancel()
        job.done.set()
        if job.speech:
            # 더 만들지 않을 음성을 재생하거나 기다리는 청자가 남지 않게 한다.
            for listener in self._listeners.values():
                listener.cancel(lambda clip: clip.pcm is job.speech)

    def _cancel(
        self, matches: Callable[[TtsRequest], bool], *, reconnected: Set[str] = frozenset()
    ) -> None:
        for listener in self._listeners.values():
            # 재접속한 화자의 완성된 합성음은 유지하지만 이전 세션의 원음은 버린다.
            listener.cancel(
                lambda clip: (
                    matches(clip.request)
                    or (clip.original is not None and clip.request.participant_id in reconnected)
                )
            )
        for job in self._jobs.values():
            job.listeners = [
                item for item in job.listeners if self._listeners.get(item.listener_id) is item
            ]
            if (
                not job.listeners
                or matches(job.request)
                or job.request.participant_id in reconnected
            ):
                for item in job.listeners:
                    item.put(job.request.sequence, None)
                job.listeners.clear()
                job.ready = None  # 취소한 말은 합성에 성공한 것으로 돌려주지 않는다.
                self._retire(job)

    def cancel(self, utterance_id: str) -> None:
        self._cancel(lambda request: request.utterance_id == utterance_id)

    def is_pending(self, utterance_id: str) -> bool:
        """등록한 합성부터 마지막 청자의 송출 종료까지 조회한다. 기기 재생 확인은 제외한다."""
        if not isinstance(utterance_id, str) or not utterance_id.strip():
            return False
        if any(
            job.listeners and job.request.utterance_id == utterance_id and not job.announced
            for job in self._jobs.values()
        ):
            return True
        for listener in self._listeners.values():
            if any(clip.request.utterance_id == utterance_id for clip in listener.pending.values()):
                return True
            if any(
                clip.request.utterance_id == utterance_id
                and not task.done()
                and not task.cancelling()
                for clip, task in listener.playing.values()
            ):
                return True
        return False

    def cancel_pending(self, utterance_id: str) -> None:
        """등록된 대상 중 송출 전인 청자만 건너뛴다. 번역 중인 대상은 워커가 처리한다."""
        if not isinstance(utterance_id, str) or not utterance_id.strip():
            return
        for listener in self._listeners.values():
            listener.cancel(lambda c: c.request.utterance_id == utterance_id, pending_only=True)
        for job in self._jobs.values():
            if not job.listeners or job.request.utterance_id != utterance_id:
                continue
            sequence = job.request.sequence
            # 청자들이 공유하는 합성이므로 한 명이라도 송출 중이면 합성기를 멈추지 않는다.
            sending = []
            for listener in job.listeners:
                if sequence in listener.started:
                    sending.append(listener)
                else:
                    listener.put(sequence, None)
            job.listeners = sending
            if not sending:
                job.ready = None
                self._retire(job)

    def cancel_speaker(self, participant_id: str) -> None:
        """화자의 연결이나 마이크가 끊기면 재생 중이거나 기다리던 그 사람의 말을 모두 버린다."""
        self._cancel(lambda request: request.participant_id == participant_id)

    def _audience(
        self,
        start: RoomSnapshot | UtteranceStart,
        sequence: int,
        target_lang: str,
        speaker_id: str | None,
    ) -> list[_Listener]:
        snapshot = start.snapshot if isinstance(start, UtteranceStart) else start
        self._check_room(snapshot)

        def same_session(key: str) -> bool:
            session = self._sessions.get(key)
            return (
                session is not None
                and sequence >= session.first_sequence
                and snapshot.version >= session.version
                and (not isinstance(start, UtteranceStart) or start.sessions.get(key) is session)
            )

        speaker = snapshot.participants.get(speaker_id) if speaker_id else None
        can_send = (
            speaker_id is not None
            and same_session(speaker_id)
            and _available(speaker)
            and _available(self._snapshot.participants.get(speaker_id))
            and speaker["speak_lang"] != target_lang
        )
        listeners = []
        for key, listener in self._listeners.items():
            person = snapshot.participants.get(key)
            if (
                isinstance(start, UtteranceStart)
                and person
                and person["listen_lang"] == target_lang
            ):
                listener.unassigned.pop(start, None)
                listener.changed.set()
            if not listener.accepts(sequence) or sequence in listener.reserved:
                continue
            if not person or not same_session(key) or person["interpretation_on"] is not True:
                listener.put(sequence, None)
            elif person["listen_lang"] == target_lang:
                if can_send and key != speaker_id:
                    listeners.append(listener)
                else:
                    listener.put(sequence, None)
        return listeners

    def skip(
        self,
        sequence: int,
        target_lang: str,
        *,
        snapshot: RoomSnapshot | UtteranceStart | None = None,
        original: OriginalAudio | None = None,
    ) -> None:
        """인식·번역 실패 시 워커가 원음을 허용한 경우에는 시작 상태도 함께 받는다."""
        if (sequence, target_lang) in self._jobs:
            return
        if snapshot is None:
            for listener in self._listeners.values():
                if sequence not in listener.reserved and listener.listens_to(sequence, target_lang):
                    listener.put(sequence, None)
            return
        listeners = self._audience(
            snapshot, sequence, target_lang, original.participant_id if original else None
        )
        if original is None:
            return
        # 원음에만 쓰이는 송출 식별 정보다. 번역문과 합성 결과를 만들어 내지 않는다.
        request = TtsRequest(
            original.utterance_id,
            original.participant_id,
            sequence,
            target_lang,
            "",
            False,
            False,
            None,
            "",
        )
        for listener in listeners:
            self._put_original(listener, request, original)

    @staticmethod
    def _put_original(listener: _Listener, request: TtsRequest, original: OriginalAudio) -> None:
        request = replace(request, voice_sample_id=None)
        clip = (
            _Clip(request, original.pcm, original)
            if original.permits(listener.listener_id, request)
            else None
        )
        listener.put(request.sequence, clip)

    def _default_voice(self, speaker: dict) -> str:
        voice = speaker.get("default_voice_id")
        if isinstance(voice, str) and voice.strip():
            return voice
        number = speaker.get("number")
        if self._default_voice_for_number and type(number) is int and number > 0:
            try:
                voice = self._default_voice_for_number(number)
            except Exception:  # noqa: BLE001 - 배정기 오류도 아래 합성 실패 경로에서 보고한다.
                return ""
            if isinstance(voice, str) and voice.strip():
                return voice
        return ""

    async def submit(
        self,
        translation: TranslationResult,
        snapshot: RoomSnapshot | UtteranceStart,
        *,
        sequence: int,
        ready_voice_sample_ids: Set[str] = frozenset(),
        original: OriginalAudio | None = None,
    ) -> TtsResult | None:
        """발화 시작 당시 상태를 사용한다. 확인기가 있으면 사전 목록 대신 권한을 직접 조회한다."""
        key = (sequence, translation.target_lang)
        if key in self._jobs:
            return None
        listeners = self._audience(
            snapshot, sequence, translation.target_lang, translation.participant_id
        )
        if not listeners:
            return None
        if isinstance(snapshot, UtteranceStart):
            snapshot = snapshot.snapshot
        speaker = snapshot.participants[translation.participant_id]
        sample = speaker.get("voice_sample_id")
        request = build_tts_request(
            translation,
            sequence=sequence,
            voice_sample_id=sample
            if speaker["voice_clone_on"] is True
            and isinstance(sample, str)
            and sample.strip()
            and (self._ready_ids is not None or sample in ready_voice_sample_ids)
            else None,
            default_voice_id=self._default_voice(speaker),
        )
        if request is None:
            for listener in listeners:
                listener.put(sequence, None)
            return None
        if not _allowed(request, self._snapshot):
            request = replace(request, voice_sample_id=None)

        return await self._finish(self._start(request, listeners), original)

    def _start(self, request: TtsRequest, listeners: list[_Listener]) -> _Job:
        key = (request.sequence, request.target_lang)
        for listener in listeners:
            listener.reserved[request.sequence] = request.participant_id
            listener.changed.set()
        started = monotonic()
        job = _Job(request, listeners, asyncio.create_task(self._render(request, started)), started)
        self._jobs[key] = job
        job.task.add_done_callback(lambda _: job.done.set())
        return job

    async def _finish(
        self, job: _Job, original: OriginalAudio | None, *, replacement: bool = False
    ) -> TtsResult | None:
        sequence = job.request.sequence
        key = (sequence, job.request.target_lang)
        try:
            while job.listeners and not job.task.done():
                if job.speech and not job.announced:
                    job.announced = True
                    clip = _Clip(job.request, job.speech, fallback=original)
                    for listener in job.listeners:
                        listener.put(sequence, clip)
                    if self._on_synthesized and not replacement:
                        self._on_synthesized(job.request, job.ready)
                await job.done.wait()
                job.done.clear()
            if not job.listeners:
                return job.ready
            request, result, pcm = job.task.result()
            if job.announced:
                if result.error_code:
                    self._replace_interrupted(job, original)
                    if self._on_synthesized:
                        self._on_synthesized(request, result)
                    return result
                return job.ready
            fallback = original if request.voice_sample_id is not None else None
            clip = _Clip(request, pcm, fallback=fallback) if not result.error_code else None
            for listener in job.listeners:
                if result.error_code and original:
                    self._put_original(listener, request, original)
                else:
                    listener.put(sequence, clip)
            if self._on_synthesized and (not replacement or result.error_code):
                self._on_synthesized(request, result)
            return result
        except asyncio.CancelledError:
            self._retire(job)
            for listener in job.listeners:
                listener.put(sequence, None)
            raise
        finally:
            if self._jobs.get(key) is job:
                del self._jobs[key]

    def _replace_interrupted(self, job: _Job, original: OriginalAudio | None) -> None:
        """앞말을 기다리느라 아직 듣지 못한 청자에게는 끊긴 통역음 대신 원음을 넣는다."""
        sequence = job.request.sequence
        for listener in self._listeners.values():
            clip = listener.pending.get(sequence)
            if clip is None or clip.pcm is not job.speech:
                continue
            del listener.pending[sequence]
            if original and clip.fallback:
                self._put_original(listener, job.request, original)
            else:
                listener.put(sequence, None)

    def use_default_voice(self, request: TtsRequest) -> None:
        """합성기 내부의 기본음 전환을 송출 전까지 유지한다."""
        job = self._jobs.get((request.sequence, request.target_lang))
        task = asyncio.current_task()
        if not job or job.task is not task or not job.listeners or task.cancelling():
            raise asyncio.CancelledError
        if request != replace(job.request, voice_sample_id=None):
            raise ValueError("기본음 요청이 현재 발화와 일치하지 않습니다.")
        job.request = request

    async def _select_voice(self, request: TtsRequest) -> TtsRequest:
        sample = request.voice_sample_id
        if self._ready_ids is None or not sample:
            return request
        # 기본음 합성 시간을 남기기 위해 복제 준비 조회에 전체 예산의 일부만 쓴다.
        budget = min(150, self._timeout_ms // 4)
        if budget:
            try:
                async with asyncio.timeout(budget / 1000) as lookup:
                    ready = await self._ready_ids(request.participant_id, sample, timeout_ms=budget)
                if not lookup.expired() and isinstance(ready, Set) and sample in ready:
                    return request
            except (OSError, ValueError, RuntimeError):
                return replace(request, voice_sample_id=None)
        return replace(request, voice_sample_id=None)

    def _dispatch_ready(self) -> None:
        # 같은 루프 차례에 준비된 요청만 정렬한다. 응답을 기다리거나 병렬 수를 줄이지 않는다.
        queues: dict[str, deque[tuple[TtsRequest, asyncio.Future[None]]]] = {}
        for request, ready in sorted(self._ready_to_render, key=lambda pair: pair[0].sequence):
            if not ready.done():
                queues.setdefault(request.participant_id, deque()).append((request, ready))
        self._ready_to_render.clear()
        while queues:
            queue = min(
                queues.values(), key=lambda q: priority_key(q[0][0].is_urgent, q[0][0].sequence)
            )
            request, ready = queue.popleft()
            ready.set_result(None)
            if not queue:
                del queues[request.participant_id]

    async def _render(
        self, request: TtsRequest, start: float
    ) -> tuple[TtsRequest, TtsResult, bytes]:
        # 합성기가 실패하면 그 전에 전달한 일부 조각도 내보내지 않는다.
        # 재생을 시작할 만큼 모였으면 끝나기를 기다리지 않고 청자에게 넘긴다.
        trace = diagnostics.current.get()
        if trace:
            trace.fields["requested_voice"] = "clone" if request.voice_sample_id else "default"
        speech = SpeechStream()
        valid = True
        heard_at = 0.0  # 받은 소리를 다 들려주는 시각
        loop = asyncio.get_running_loop()
        task = asyncio.current_task()
        job: _Job | None = None

        def receive(pcm: bytes) -> bool:
            nonlocal valid, heard_at
            if speech.ended:
                return False
            if not isinstance(pcm, bytes) or not pcm or len(pcm) % 2:
                valid = False
            if not valid:
                return False
            if trace and not speech.pcm:
                trace.mark("tts_first_chunk_at_ms")
            speech.pcm += pcm
            if job is None or job.task is not task or task.cancelling():
                return False
            if job.speech is None:
                if len(speech.pcm) < PLAYABLE_BYTES:
                    return False
                lift_limit(limit)
                heard_at = loop.time() + (len(speech.pcm) - len(pcm)) / (2 * SAMPLE_RATE_HZ)
                if trace:
                    trace.mark("tts_ready_at_ms")
                job.speech = speech
                job.ready = TtsResult(
                    job.request.utterance_id,
                    job.request.participant_id,
                    job.request.target_lang,
                    SAMPLE_RATE_HZ,
                    job.request.is_urgent,
                    job.request.is_cancel,
                    round((monotonic() - start) * 1000),
                    None,
                )
                job.done.set()
            # 합성이 재생보다 느려 잠깐 쉬었으면 그만큼 뒤로 미룬다.
            heard_at = max(heard_at, loop.time()) + len(pcm) / (2 * SAMPLE_RATE_HZ)
            lift_limit(limit, heard_at + _STALL_SECONDS)
            return True

        failed = True
        try:
            if not request.default_voice_id:
                raise ValueError("화자의 기본 음성을 결정할 수 없습니다.")
            budget = self._timeout_ms / 1000 - (monotonic() - start)
            if budget <= 0:
                raise TimeoutError
            async with asyncio.timeout(budget) as limit:
                request = await self._select_voice(request)
                ready = loop.create_future()
                if not self._ready_to_render:
                    loop.call_soon(self._dispatch_ready)
                self._ready_to_render.append((request, ready))
                await ready
                # 조회기가 취소 신호를 무시한 경우에도 복제나 기본음 합성을 시작하지 않는다.
                job = self._jobs.get((request.sequence, request.target_lang))
                if not job or job.task is not task or not job.listeners or task.cancelling():
                    raise asyncio.CancelledError
                job.request = request
                lookup_ms = round((monotonic() - start) * 1000)
                remaining = self._timeout_ms - lookup_ms
                if remaining <= 0:
                    raise TimeoutError
                if trace:
                    trace.mark("tts_start_at_ms")
                result = await self._synthesize(request, receive, timeout_ms=remaining)
                request = job.request
            if job.speech is not speech and (monotonic() - start) * 1000 >= self._timeout_ms:
                raise TimeoutError
            if (
                not isinstance(result, TtsResult)
                or result.utterance_id != request.utterance_id
                or result.participant_id != request.participant_id
                or result.target_lang != request.target_lang
                or result.is_urgent is not request.is_urgent
                or result.is_cancel is not request.is_cancel
                or type(result.duration_ms) is not int
                or result.duration_ms < 0
            ):
                raise ValueError("합성 응답과 요청이 일치하지 않습니다.")
            result = replace(result, duration_ms=result.duration_ms + lookup_ms)
            if result.error_code in ("TTS_TIMEOUT", "TTS_FAILED") and result.sample_rate_hz is None:
                return request, result, b""
            if (
                result.error_code is not None
                or result.sample_rate_hz != SAMPLE_RATE_HZ
                or not valid
                or not speech.pcm
            ):
                raise ValueError("잘못된 합성 음성입니다.")
            failed = False
            return request, result, bytes(speech.pcm)
        except TimeoutError:
            code = "TTS_TIMEOUT"
        except Exception as exc:  # noqa: BLE001 - 합성기별 예외를 공통 실패 코드로 변환한다.
            diagnostics.note_error(exc)
            code = "TTS_FAILED"
        finally:
            # 합성기가 콜백을 보관해도 이미 끝난 발화의 조각은 남기지 않는다.
            if trace:
                trace.fields["actual_voice"] = "clone" if request.voice_sample_id else "default"
                if not failed and "tts_ready_at_ms" not in trace.fields:
                    trace.mark("tts_ready_at_ms")
            speech.end(failed=failed)
        return (
            request,
            TtsResult(
                request.utterance_id,
                request.participant_id,
                request.target_lang,
                None,
                request.is_urgent,
                request.is_cancel,
                round((monotonic() - start) * 1000),
                code,
            ),
            b"",
        )

    def is_sending(self, listener_id: str, speaker_id: str) -> bool:
        """이 화자의 말이 이 청자에게 재생 중이거나 합성·재생을 기다리고 있다."""
        listener = self._listeners.get(listener_id)
        if not listener:
            return False
        playing = listener.playing.get(speaker_id)
        return (
            (playing is not None and not playing[1].done())
            or speaker_id in listener.reserved.values()
            or any(clip.request.participant_id == speaker_id for clip in listener.pending.values())
        )

    async def drain(self) -> None:
        """모든 submit이 반환된 후 남은 출력을 기다린다. 기기 재생 확인과는 별개다."""
        while True:
            if self._replacements:
                await asyncio.wait(self._replacements)
            await self._drain_outputs()
            if not self._replacements and not any(
                item.task and not item.task.done() for item in self._listeners.values()
            ):
                return

    async def _drain_outputs(self) -> None:
        outputs = [(item, item.task) for item in self._listeners.values() if item.task]
        results = await asyncio.gather(*(task for _, task in outputs), return_exceptions=True)
        for (item, _), result in zip(outputs, results, strict=True):
            if (
                isinstance(result, asyncio.CancelledError)
                and self._listeners.get(item.listener_id) is not item
            ):
                continue
            if isinstance(result, BaseException):
                raise result
        failed = self._output_failed
        self._output_failed = False
        for listener in self._listeners.values():
            failed |= listener.failed
            listener.failed = False
        if failed:
            raise RuntimeError("청자 트랙에 음성을 보내지 못했습니다.")

    async def close(self) -> None:
        self._closed = True
        tasks = [job.task for job in self._jobs.values()]
        tasks.extend(self._replacements)
        for task in self._retired:
            task.cancel()
            tasks.append(task)
        for listener in self._listeners.values():
            listener.stop()
            if listener.task:
                tasks.append(listener.task)
        self._listeners.clear()
        self._cancel(lambda _: True)
        await asyncio.gather(*tasks, return_exceptions=True)
