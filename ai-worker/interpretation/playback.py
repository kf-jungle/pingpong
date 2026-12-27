"""확정 번역 한 건을 합성해 발화 시작 때의 청자에게 순서대로 전달한다."""

import asyncio
from collections.abc import Awaitable, Callable, Set
from dataclasses import dataclass, field, replace
from math import isfinite
from time import monotonic
from typing import Protocol

from interpretation.playout import SAMPLE_RATE_HZ
from interpretation.room_snapshot import RoomSnapshot
from interpretation.stages.translation import TranslationResult
from interpretation.stages.tts import TtsRequest, TtsResult, build_tts_request

_MAX_SKIP_MARKERS = 512


class Synthesizer(Protocol):
    """복제 실패 시 제한 시간 안에서 기본음으로 대체하는 일까지 합성기가 맡는다."""

    async def __call__(
        self, request: TtsRequest, play: Callable[[bytes], None], *, timeout_ms: int
    ) -> TtsResult: ...


class ReadyIds(Protocol):
    async def __call__(
        self, participant_id: str, sample_id: str, *, timeout_ms: int
    ) -> Set[str]: ...


type Sink = Callable[[str, TtsRequest, bytes], Awaitable[None]]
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
    pcm: bytes = field(repr=False)
    original: OriginalAudio | None = None
    ready_at: float = field(default_factory=monotonic)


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
        self.skipped: set[int] = set()
        self.failed = False
        self.changed = asyncio.Event()
        self.current: TtsRequest | None = None
        self.task: asyncio.Task[None] | None = None

    def set_language(self, sequence: int, language: str | None) -> None:
        # 완료되지 않은 번역은 발화 시작 당시의 언어로 수신한다.
        last = max(self.languages)
        if self.languages[last] != language:
            self.languages[sequence] = language
            self.changed.set()

    def _advance_skips(self) -> None:
        while True:
            if self.next_sequence in self.skipped:
                self.skipped.remove(self.next_sequence)
                self.next_sequence += 1
                continue
            start = max(n for n in self.languages if n <= self.next_sequence)
            if self.languages[start] is not None:
                return
            # 통역 OFF 구간은 워커가 submit과 skip을 모두 생략할 수 있다.
            resume = min((n for n in self.languages if n > self.next_sequence), default=None)
            if resume is None:
                return
            self.next_sequence = resume

    def listens_to(self, sequence: int, language: str) -> bool:
        if not self.accepts(sequence):
            return False
        start = max(n for n in self.languages if n <= self.next_sequence)
        self.languages = {n: lang for n, lang in self.languages.items() if n >= start}
        return self.languages[max(n for n in self.languages if n <= sequence)] == language

    def accepts(self, sequence: int) -> bool:
        return (
            sequence >= self.next_sequence
            and sequence > self.skipped_through
            and sequence not in self.pending
            and sequence not in self.skipped
        )

    def put(self, sequence: int, clip: _Clip | None) -> None:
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

    def cancel(self, matches: Callable[[TtsRequest], bool]) -> None:
        for number, clip in list(self.pending.items()):
            if matches(clip.request):
                del self.pending[number]
                self.put(number, None)
        if self.current and matches(self.current) and self.task:
            self.task.cancel()

    def stop(self) -> None:
        self.pending.clear()
        self.skipped.clear()
        if self.task:
            self.task.cancel()

    async def _run(self) -> None:
        while self.pending or self.skipped:
            if self.next_sequence <= self.skipped_through:
                # 이미 준비된 음성은 표식 정리와 관계없이 보낸다.
                end = self.skipped_through + 1
                self.next_sequence = min(end, min(self.pending, default=end))
            self._advance_skips()
            if not self.pending:
                return
            if self.next_sequence not in self.pending:
                # 먼저 준비된 음성의 대기 기한을 뒤의 결과나 skip으로 늘리지 않는다.
                oldest = min(clip.ready_at for clip in self.pending.values())
                remaining = oldest + self.wait_seconds - monotonic()
                if remaining > 0:
                    self.changed.clear()
                    try:
                        async with asyncio.timeout(remaining):
                            await self.changed.wait()
                        continue
                    except TimeoutError:
                        # 같은 시점에 도착하거나 취소된 발화가 있는지 다시 본다.
                        continue
                self.next_sequence = min(self.pending)
                self.skipped = {n for n in self.skipped if n > self.next_sequence}
            clip = self.pending.pop(self.next_sequence)
            self.next_sequence += 1
            self.current = clip.request
            try:
                if clip.original is None:
                    await self.sink(self.listener_id, clip.request, clip.pcm)
                elif clip.original.permits(self.listener_id, clip.request):
                    # 원음도 앞 번호를 기다린다. 마감은 시작에만 적용한다.
                    await clip.original.sink(self.listener_id, clip.request, clip.pcm)
            except asyncio.CancelledError:
                # 취소된 발화의 뒷부분은 버리되 같은 청자의 다음 발화는 계속 보낸다.
                if not self.pending:
                    return
            except Exception:  # noqa: BLE001 - LiveKit capture_frame도 일반 Exception을 쓴다.
                # 원문이 섞일 수 있는 오류를 저장하지 않고 drain에서 송출 실패를 알린다.
                self.failed = True
            finally:
                self.current = None
                del clip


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


@dataclass
class _Job:
    request: TtsRequest
    listeners: list[_Listener]
    task: asyncio.Task[tuple[TtsRequest, TtsResult, bytes]]


class RoomPlayback:
    """방마다 하나를 만든다. sink는 해당 음성을 모두 보내면 반환하고 취소 시 버퍼를 비운다.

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
        self._speaker_start = dict.fromkeys(snapshot.participants, next_sequence)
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

    async def update(
        self, snapshot: RoomSnapshot, *, next_sequence: int, reconnected: Set[str] = frozenset()
    ) -> None:
        """수신 언어와 통역 설정은 다음 발화부터 적용하고 퇴장, 재접속 시 이전 대기열은 버린다."""
        self._check_room(snapshot)
        if snapshot.version < self._snapshot.version or next_sequence < 1:
            raise ValueError("이전 방 상태이거나 시작 번호가 잘못됐습니다.")
        self._speaker_start = {
            key: next_sequence
            if key in reconnected
            else self._speaker_start.get(key, next_sequence)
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
            lambda request: request.participant_id in reconnected or not _allowed(request, snapshot)
        )
        self._add_listeners(snapshot, next_sequence)
        if stopped:
            await asyncio.gather(*stopped, return_exceptions=True)

    def _cancel(self, matches: Callable[[TtsRequest], bool]) -> None:
        for listener in self._listeners.values():
            listener.cancel(matches)
        for job in self._jobs.values():
            job.listeners = [
                item for item in job.listeners if self._listeners.get(item.listener_id) is item
            ]
            if not job.listeners or matches(job.request):
                for item in job.listeners:
                    item.put(job.request.sequence, None)
                job.listeners.clear()
                job.task.cancel()

    def cancel(self, utterance_id: str) -> None:
        self._cancel(lambda request: request.utterance_id == utterance_id)

    def skip(self, sequence: int, target_lang: str) -> None:
        if (sequence, target_lang) not in self._jobs:
            for listener in self._listeners.values():
                if listener.listens_to(sequence, target_lang):
                    listener.put(sequence, None)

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
        snapshot: RoomSnapshot,
        *,
        sequence: int,
        ready_voice_sample_ids: Set[str] = frozenset(),
        original: OriginalAudio | None = None,
    ) -> TtsResult | None:
        """발화 시작 당시 상태를 사용한다. 확인기가 있으면 사전 목록 대신 권한을 직접 조회한다."""
        self._check_room(snapshot)
        key = (sequence, translation.target_lang)
        if key in self._jobs:
            return None
        listeners = []
        for listener in self._listeners.values():
            if not listener.listens_to(sequence, translation.target_lang):
                continue
            person = snapshot.participants.get(listener.listener_id)
            if (
                person
                and person["interpretation_on"] is True
                and person["listen_lang"] == translation.target_lang
                and listener.listener_id != translation.participant_id
            ):
                listeners.append(listener)
            else:
                listener.put(sequence, None)

        speaker = snapshot.participants.get(translation.participant_id)
        if (
            not listeners
            or not _available(speaker)
            or sequence < self._speaker_start.get(translation.participant_id, sequence + 1)
            or speaker["speak_lang"] == translation.target_lang
        ):
            self.skip(*key)
            return None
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
        if request is None or not _allowed(request, self._snapshot):
            self.skip(*key)
            return None

        job = _Job(request, listeners, asyncio.create_task(self._render(request)))
        self._jobs[key] = job
        try:
            request, result, pcm = await job.task
            if not job.listeners:
                return None
            clip = _Clip(request, pcm) if not result.error_code else None
            for listener in job.listeners:
                if (
                    result.error_code
                    and original
                    and original.permits(listener.listener_id, request)
                ):
                    listener.put(sequence, _Clip(request, original.pcm, original))
                else:
                    listener.put(sequence, clip)
            if self._on_synthesized:
                self._on_synthesized(request, result)
            return result
        except asyncio.CancelledError:
            if not job.listeners:
                return None
            for listener in job.listeners:
                listener.put(sequence, None)
            raise
        finally:
            del self._jobs[key]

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

    async def _render(self, request: TtsRequest) -> tuple[TtsRequest, TtsResult, bytes]:
        # 합성기가 실패하면 그 전에 전달한 일부 조각도 내보내지 않는다.
        chunks: list[bytes] | None = []

        def receive(pcm: bytes) -> None:
            if chunks is not None:
                chunks.append(pcm)

        start = monotonic()
        try:
            if not request.default_voice_id:
                raise ValueError("화자의 기본 음성을 결정할 수 없습니다.")
            async with asyncio.timeout(self._timeout_ms / 1000):
                request = await self._select_voice(request)
                # 조회기가 취소 신호를 무시한 경우에도 복제나 기본음 합성을 시작하지 않는다.
                task = asyncio.current_task()
                if task and task.cancelling():
                    raise asyncio.CancelledError
                lookup_ms = round((monotonic() - start) * 1000)
                remaining = self._timeout_ms - lookup_ms
                if remaining <= 0:
                    raise TimeoutError
                result = await self._synthesize(request, receive, timeout_ms=remaining)
            if (monotonic() - start) * 1000 >= self._timeout_ms:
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
                or not chunks
                or not all(
                    isinstance(chunk, bytes) and chunk and len(chunk) % 2 == 0 for chunk in chunks
                )
            ):
                raise ValueError("잘못된 합성 음성입니다.")
            return request, result, b"".join(chunks)
        except TimeoutError:
            code = "TTS_TIMEOUT"
        except Exception:  # noqa: BLE001 - 합성기별 예외를 공통 실패 코드로 변환한다.
            code = "TTS_FAILED"
        finally:
            # 합성기가 콜백을 보관해도 이미 끝난 발화의 조각은 남기지 않는다.
            chunks = None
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

    async def drain(self) -> None:
        """모든 submit이 반환된 후 남은 출력을 기다린다. 기기 재생 확인과는 별개다."""
        await asyncio.gather(*(item.task for item in self._listeners.values() if item.task))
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
        for listener in self._listeners.values():
            listener.stop()
            if listener.task:
                tasks.append(listener.task)
        self._listeners.clear()
        self._cancel(lambda _: True)
        await asyncio.gather(*tasks, return_exceptions=True)
