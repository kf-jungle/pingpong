"""확정 번역 한 건을 합성해 발화 시작 때의 청자에게 순서대로 전달한다."""

import asyncio
from collections.abc import Awaitable, Callable, Set
from dataclasses import dataclass, field, replace
from math import isfinite
from time import monotonic
from typing import Protocol
from weakref import WeakKeyDictionary

from interpretation.playout import SAMPLE_RATE_HZ, SpeechAudio, speed_up_speech
from interpretation.room_snapshot import RoomSnapshot
from interpretation.stages.translation import TranslationResult
from interpretation.stages.tts import TtsRequest, TtsResult, build_tts_request

_MAX_SKIP_MARKERS = 512
_CATCH_UP_SECONDS = 0.5
_HEAVY_BACKLOG_SECONDS = 3.0


class Synthesizer(Protocol):
    """복제 실패 시 제한 시간 안에서 기본음으로 대체하는 일까지 합성기가 맡는다."""

    async def __call__(
        self, request: TtsRequest, play: Callable[[bytes], None], *, timeout_ms: int
    ) -> TtsResult: ...


class ReadyIds(Protocol):
    async def __call__(
        self, participant_id: str, sample_id: str, *, timeout_ms: int
    ) -> Set[str]: ...


# 다 만든 음성은 bytes로, 아직 만드는 중인 음성은 조각이 이어 붙는 SpeechAudio로 넘긴다.
type Sink = Callable[[str, TtsRequest, bytes | SpeechAudio], Awaitable[None]]
type Completion = Callable[[TtsRequest, TtsResult], None]
# 통역음의 첫 소리가 준비됐거나 합성에 실패한 때, 합성을 맡긴 뒤 걸린 시간(ms)과 함께 부른다.
type Ready = Callable[[TtsRequest, int], None]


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
    """합성음이면 audio, 대신 들려줄 원음이면 original이 있다."""

    request: TtsRequest
    audio: SpeechAudio | None = None
    original: OriginalAudio | None = None
    fallback: OriginalAudio | None = None
    ready_at: float = field(default_factory=lambda: monotonic())


class _Listener:
    def __init__(
        self, listener_id: str, language: str, next_sequence: int, sink: Sink, wait_ms: int
    ) -> None:
        self.listener_id = listener_id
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

    def cancel(self, matches: Callable[[_Clip], bool]) -> None:
        for number, clip in list(self.pending.items()):
            if matches(clip):
                del self.pending[number]
                self.put(number, None)
        for clip, task in self.playing.values():
            if matches(clip):
                task.cancel()

    def withdraw(self, sequence: int, audio: SpeechAudio) -> bool:
        """아직 재생하지 않은 음성을 대기열에서 뺀다. 이미 들려주기 시작했으면 거짓이다."""
        clip = self.pending.get(sequence)
        if clip is None or clip.audio is not audio:
            return False
        del self.pending[sequence]
        return True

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
                    return number
            elif number not in self.skipped:
                return None
            number += 1

    async def _send(self, clip: _Clip) -> None:
        request = clip.request
        if clip.original is not None:
            if clip.original.permits(self.listener_id, request):
                await clip.original.sink(self.listener_id, request, clip.original.pcm)
            return
        if not clip.audio.complete:
            # 속도를 바꾸려면 문장 전체가 필요하므로 만드는 중인 말은 원래 속도로 들려준다.
            await self.sink(self.listener_id, request, clip.audio)
            return
        # 밀린 말은 버리지 않고 음높이를 유지한 채 따라잡는다.
        pcm = bytes(clip.audio.pcm)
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
        await self.sink(self.listener_id, request, pcm)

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
            clip = replace(self.pending.pop(number), fallback=None)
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
    started: float
    # 첫 소리를 들려줄 마감. monotonic() 기준 초다.
    deadline: float
    original: OriginalAudio | None
    # 이미 성공을 알린 복제음을 기본음으로 다시 만드는 중이다.
    replacement: bool
    audio: SpeechAudio = field(init=False)
    task: asyncio.Task[tuple[TtsRequest, TtsResult]] = field(init=False)
    # 합성을 맡긴 때부터 청자들의 대기열에 넣기까지 걸린 시간. 그 뒤로는 다시 합성하지 않는다.
    ready_ms: int | None = None
    changed: asyncio.Event = field(default_factory=asyncio.Event)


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
        start_buffer_ms: int = 0,
        on_ready: Ready | None = None,
        on_synthesized: Completion | None = None,
        default_voice_for_number: Callable[[int], str] | None = None,
        ready_ids: ReadyIds | None = None,
    ) -> None:
        """timeout_ms는 첫 소리까지의 제한이자, 재생을 시작한 뒤 다음 조각을 기다리는 한도다.

        start_buffer_ms만큼 모이면 합성이 끝나기 전에 재생을 시작한다. 문장보다 길게 잡으면
        모두 만든 뒤에 재생한다.
        """
        if timeout_ms <= 0 or max_wait_ms < 0 or next_sequence < 1 or start_buffer_ms < 0:
            raise ValueError("합성 시간, 대기 시간, 시작 번호 또는 시작 버퍼가 잘못됐습니다.")
        self._snapshot = snapshot
        self._synthesize = synthesize
        self._sink = sink
        self._timeout_ms = timeout_ms
        self._max_wait_ms = max_wait_ms
        self._start_buffer_bytes = start_buffer_ms * SAMPLE_RATE_HZ * 2 // 1000
        self._on_ready = on_ready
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
        withdrawn = [
            job
            for job in self._jobs.values()
            # 이미 끝난 합성은 submit이 결과를 알리도록 두고, 대기 중인 음성만 아래에서 바꾼다.
            if job.listeners and not job.task.done() and not _allowed(job.request, snapshot)
        ]
        for job in withdrawn:
            # 이전 합성기가 취소를 무시해도 그 결과는 더 이상 기다리지 않는다.
            self._retire(job)
            if job.ready_ms is not None:
                # 들은 청자와 아직인 청자가 섞여 있으므로 아래에서 청자마다 멈추거나 바꾼다.
                job.listeners.clear()
            else:
                # 복제만 철회되면 원래의 기한 안에서 기본음으로 전환한다.
                job.request = replace(job.request, voice_sample_id=None)
                self._launch(job)
        self._replace_queued_clones(snapshot, reconnected)
        self._add_listeners(snapshot, next_sequence)
        if stopped:
            await asyncio.gather(*stopped, return_exceptions=True)

    def _replace_queued_clones(self, snapshot: RoomSnapshot, reconnected: Set[str]) -> None:
        # 청자마다 재생 위치가 다르다. 아직 재생하지 않은 청자끼리만 기본음을 공유한다.
        replacements: dict[tuple[int, str], tuple[_Clip, list[_Listener]]] = {}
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
                replacements.setdefault(key, (clip, []))[1].append(listener)
            # 이미 시작한 복제음은 중단하되 같은 문장을 처음부터 반복하지 않는다.
            listener.cancel(lambda clip: not _allowed(clip.request, snapshot))

        for clip, listeners in replacements.values():
            job = self._start(
                replace(clip.request, voice_sample_id=None),
                listeners,
                clip.fallback,
                # 만들던 중이었으면 아직 성공을 알리지 않았으므로 새 결과를 알려야 한다.
                replacement=clip.audio.complete,
            )
            task = asyncio.create_task(self._finish(job))
            self._replacements.add(task)
            task.add_done_callback(self._replacement_done)

    def _replacement_done(self, task: asyncio.Task[TtsResult | None]) -> None:
        self._replacements.discard(task)
        if not task.cancelled() and task.exception() is not None:
            self._output_failed = True

    def _retire(self, job: _Job) -> None:
        job.audio.end(complete=False)
        self._retired.add(job.task)
        job.task.add_done_callback(self._retired.discard)
        job.task.cancel()
        job.changed.set()

    def _cancel(
        self, matches: Callable[[TtsRequest], bool], *, reconnected: Set[str] = frozenset()
    ) -> None:
        for listener in self._listeners.values():
            # 재접속한 화자의 완성된 합성음은 유지하지만, 이전 세션의 원음과 만들던 음성은 버린다.
            listener.cancel(
                lambda clip: (
                    matches(clip.request)
                    or (
                        clip.request.participant_id in reconnected
                        and (clip.audio is None or not clip.audio.complete)
                    )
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
                self._retire(job)

    def cancel(self, utterance_id: str) -> None:
        self._cancel(lambda request: request.utterance_id == utterance_id)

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
            _Clip(request, original=original)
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
        deadline: float | None = None,
    ) -> TtsResult | None:
        """발화 시작 당시 상태를 사용한다. 확인기가 있으면 사전 목록 대신 권한을 직접 조회한다.

        deadline은 첫 소리를 들려줄 마감(`monotonic()` 기준 초)이며 timeout_ms보다 이르면 앞선다.
        마지막 조각까지 만들거나 실패한 뒤에 돌아온다.
        """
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

        return await self._finish(self._start(request, listeners, original, deadline=deadline))

    def _start(
        self,
        request: TtsRequest,
        listeners: list[_Listener],
        original: OriginalAudio | None,
        *,
        deadline: float | None = None,
        replacement: bool = False,
    ) -> _Job:
        for listener in listeners:
            listener.reserved[request.sequence] = request.participant_id
            listener.changed.set()
        started = monotonic()
        limit = started + self._timeout_ms / 1000
        job = _Job(
            request,
            listeners,
            started,
            limit if deadline is None else min(limit, deadline),
            original,
            replacement,
        )
        self._jobs[request.sequence, request.target_lang] = job
        self._launch(job)
        return job

    def _launch(self, job: _Job) -> None:
        job.audio = SpeechAudio()
        job.task = asyncio.create_task(self._render(job, job.audio))
        job.task.add_done_callback(lambda _: job.changed.set())

    def _deliver(self, job: _Job) -> None:
        """첫 소리가 준비됐다. 청자마다 자기 차례에 재생하고 조각은 그 뒤로도 이어 붙는다."""
        job.ready_ms = self._report_ready(job)
        fallback = job.original if job.request.voice_sample_id is not None else None
        clip = _Clip(job.request, job.audio, fallback=fallback)
        for listener in job.listeners:
            listener.put(job.request.sequence, clip)

    def _report_ready(self, job: _Job) -> int:
        elapsed_ms = round((monotonic() - job.started) * 1000)
        if self._on_ready and not job.replacement:
            self._on_ready(job.request, elapsed_ms)
        return elapsed_ms

    def _fail(self, job: _Job) -> None:
        """이미 듣고 있던 청자는 거기서 멈추고, 차례를 기다리던 청자에게만 원음을 대신 넣는다."""
        job.audio.end(complete=False)
        if job.ready_ms is None:
            self._report_ready(job)
        sequence = job.request.sequence
        for listener in job.listeners:
            if job.ready_ms is not None and not listener.withdraw(sequence, job.audio):
                continue
            if job.original:
                self._put_original(listener, job.request, job.original)
            else:
                listener.put(sequence, None)

    async def _finish(self, job: _Job) -> TtsResult | None:
        key = (job.request.sequence, job.request.target_lang)
        try:
            while job.listeners and not job.task.done():
                await job.changed.wait()
                job.changed.clear()
            if not job.listeners:
                return None
            request, result = job.task.result()
            if self._on_synthesized and (not job.replacement or result.error_code):
                self._on_synthesized(request, result)
            return result
        except asyncio.CancelledError:
            self._retire(job)
            for listener in job.listeners:
                listener.cancel(lambda clip: clip.audio is job.audio)
                listener.put(job.request.sequence, None)
            raise
        finally:
            # 만들던 복제음을 기본음으로 바꾸면 같은 번호의 새 작업이 이미 들어와 있다.
            if self._jobs.get(key) is job:
                del self._jobs[key]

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

    async def _render(self, job: _Job, audio: SpeechAudio) -> tuple[TtsRequest, TtsResult]:
        request = job.request
        task = asyncio.current_task()
        idle_seconds = self._timeout_ms / 1000
        limit = asyncio.timeout(job.deadline - monotonic())

        def receive(pcm: bytes) -> None:
            # 합성기가 콜백을 보관하거나 취소를 무시해도 이미 끝난 발화에는 붙이지 않는다.
            if audio.ended or limit.expired():
                return
            if not isinstance(pcm, bytes) or not pcm or len(pcm) % 2:
                raise ValueError("잘못된 합성 음성입니다.")
            audio.append(pcm)
            if job.ready_ms is None and len(audio.pcm) >= self._start_buffer_bytes:
                if monotonic() >= job.deadline:
                    raise TimeoutError
                self._deliver(job)
            if job.ready_ms is not None:
                # 첫 소리가 나간 뒤로는 문장 길이와 관계없이 다음 조각이 멈췄는지만 본다.
                limit.reschedule(asyncio.get_running_loop().time() + idle_seconds)

        try:
            if not request.default_voice_id:
                raise ValueError("화자의 기본 음성을 결정할 수 없습니다.")
            if monotonic() >= job.deadline:
                raise TimeoutError
            async with limit:
                request = await self._select_voice(request)
                # 조회기가 취소 신호를 무시한 경우에도 복제나 기본음 합성을 시작하지 않는다.
                if audio.ended or task.cancelling():
                    raise asyncio.CancelledError
                job.request = request
                lookup_ms = round((monotonic() - job.started) * 1000)
                remaining = round((job.deadline - monotonic()) * 1000)
                if remaining <= 0:
                    raise TimeoutError
                result = await self._synthesize(request, receive, timeout_ms=remaining)
            if audio.ended:  # 취소를 무시하고 돌아온 결과다.
                raise asyncio.CancelledError
            request = job.request
            if job.ready_ms is None and monotonic() >= job.deadline:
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
                self._fail(job)
                return request, result
            if (
                result.error_code is not None
                or result.sample_rate_hz != SAMPLE_RATE_HZ
                or not audio.pcm
            ):
                raise ValueError("잘못된 합성 음성입니다.")
            audio.end(complete=True)
            if job.ready_ms is None:
                self._deliver(job)
            return request, replace(result, duration_ms=job.ready_ms)
        except TimeoutError:
            # 재생을 시작한 뒤에 멈춘 것은 첫 소리의 시간 초과와 구분한다.
            code = "TTS_TIMEOUT" if job.ready_ms is None else "TTS_FAILED"
        except Exception:  # noqa: BLE001 - 합성기별 예외를 공통 실패 코드로 변환한다.
            code = "TTS_FAILED"
        if audio.ended:
            raise asyncio.CancelledError
        self._fail(job)
        return (
            job.request,
            TtsResult(
                request.utterance_id,
                request.participant_id,
                request.target_lang,
                None,
                request.is_urgent,
                request.is_cancel,
                round((monotonic() - job.started) * 1000),
                code,
            ),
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
