"""청자 전용 LiveKit 트랙에 송출한다. 트랙 게시와 구독 권한은 통화 워커가 맡는다."""

import asyncio
import logging
import time
from collections.abc import Callable, Mapping

import av
import numpy as np
from livekit import rtc

from interpretation.stages.tts import TtsRequest

logger = logging.getLogger(__name__)

SAMPLE_RATE_HZ = 24_000
_FRAME_SAMPLES = SAMPLE_RATE_HZ // 50
_FRAME_BYTES = _FRAME_SAMPLES * 2


class SpeechAudio:
    """합성 중인 한 문장. 조각은 뒤에만 붙고 청자마다 자기 위치에서 읽는다."""

    def __init__(self) -> None:
        self.pcm = bytearray()
        # 더 붙을 조각이 없으면 ended, 그중 문장을 끝까지 만들었으면 complete도 참이다.
        self.ended = False
        self.complete = False
        self.readers: set[asyncio.Event] = set()

    def append(self, pcm: bytes) -> None:
        self.pcm += pcm
        self._wake()

    def end(self, *, complete: bool) -> None:
        if not self.ended:
            self.ended = True
            self.complete = complete
            self._wake()

    def _wake(self) -> None:
        for reader in self.readers:
            reader.set()


def speed_up_speech(pcm: bytes, speed: float) -> bytes:
    """밀린 통역 한 문장을 음높이는 그대로 두고 빠르게 재생한다."""
    try:
        frame = av.AudioFrame(format="s16", layout="mono", samples=len(pcm) // 2)
        frame.sample_rate = SAMPLE_RATE_HZ
        frame.planes[0].update(pcm)
        graph = av.filter.Graph()
        graph.link_nodes(
            graph.add_abuffer(sample_rate=SAMPLE_RATE_HZ, format="s16", layout="mono"),
            graph.add("atempo", str(speed)),
            graph.add("abuffersink"),
        )
        graph.configure()
        graph.push(frame)
        graph.push(None)
        chunks = []
        while True:
            try:
                part = graph.pull()
            except av.error.EOFError:
                return b"".join(chunks) or pcm
            # FFmpeg이 정렬을 위해 덧붙인 여백은 송출하지 않는다.
            chunks.append(bytes(part.planes[0])[: part.samples * 2])
    except (av.error.FFmpegError, ValueError):
        # 속도 변환을 지원하지 않는 환경에서도 합성한 문장은 그대로 들려준다.
        return pcm


def _mix_frame(parts: list[bytes]) -> rtc.AudioFrame:
    data = parts[0]
    if len(parts) > 1:
        # 중간 합을 16비트로 계산하면 큰 소리가 반대 부호로 뒤집힌다.
        samples = np.frombuffer(b"".join(parts), dtype="<i2").reshape(len(parts), -1)
        mixed = samples.sum(axis=0, dtype=np.float32) / len(parts) ** 0.5
        data = np.clip(mixed, -32768, 32767).astype("<i2").tobytes()
    return rtc.AudioFrame(data, SAMPLE_RATE_HZ, 1, _FRAME_SAMPLES)


class _Reader:
    """청자 한 명이 한 문장을 읽는 위치와, 다음 조각이 늦어 소리가 비었던 시간."""

    def __init__(self, audio: SpeechAudio) -> None:
        self.audio = audio
        self.gaps = 0
        self.gap_seconds = 0.0
        self._position = 0
        self._gap_from: float | None = None

    @property
    def finished(self) -> bool:
        return self.audio.ended and self._position >= len(self.audio.pcm)

    def read(self, source: rtc.AudioSource) -> bytes | None:
        """20ms 프레임 하나. 한 프레임이 모이지 않았으면 낱말 중간을 0으로 채우지 않고 기다린다."""
        frame = bytes(self.audio.pcm[self._position : self._position + _FRAME_BYTES])
        if not frame or (len(frame) < _FRAME_BYTES and not self.audio.ended):
            if self._position and not self.audio.ended and self._gap_from is None:
                self._gap_from = self._heard_at(source)
            return None
        if self._gap_from is not None:
            # 송출 버퍼에 남은 소리로 메운 만큼과 한 프레임보다 짧은 틈은 끊김으로 세지 않는다.
            gap = self._heard_at(source) - self._gap_from
            self._gap_from = None
            if gap * SAMPLE_RATE_HZ >= _FRAME_SAMPLES:
                self.gaps += 1
                self.gap_seconds += gap
        self._position += len(frame)
        return frame.ljust(_FRAME_BYTES, b"\0")

    @staticmethod
    def _heard_at(source: rtc.AudioSource) -> float:
        return time.monotonic() + source.queued_duration


class _Mix:
    """청자별 송출 작업 하나만 LiveKit 버퍼에 쓰고 화자는 프레임 경계에서 합류한다."""

    def __init__(self) -> None:
        self.streams: dict[asyncio.Future[None], _Reader] = {}
        # 새 화자가 합류하거나 재생 중인 문장에 조각이 붙으면 켜진다.
        self.changed = asyncio.Event()

    async def run(self, source: rtc.AudioSource, current: Callable[[], bool]) -> None:
        capture = None
        try:
            while self.streams:
                if not current():
                    raise RuntimeError("송출 중에 청자 트랙이 변경되었습니다.")
                self.changed.clear()
                # 조각이 늦은 화자만 이번 프레임에서 빠지고 다른 화자는 계속 들린다.
                parts = [part for item in self.streams.values() if (part := item.read(source))]
                finished = [done for done, item in self.streams.items() if item.finished]
                if parts:
                    capture = asyncio.ensure_future(source.capture_frame(_mix_frame(parts)))
                    await asyncio.shield(capture)
                elif not finished:
                    await self.changed.wait()
                    continue
                if all(item.finished for item in self.streams.values()):
                    await source.wait_for_playout()
                for done in finished:
                    self.streams.pop(done, None)
                    if not done.done():
                        done.set_result(None)
        except asyncio.CancelledError:
            for done in self.streams:
                done.cancel()
            raise
        except Exception as exc:  # noqa: BLE001 - LiveKit 송출 실패를 모든 대기자에게 전달한다.
            for done in self.streams:
                if not done.done():
                    done.set_exception(exc)
        finally:
            if self.streams or (capture and not capture.done()):
                source.clear_queue()
                if capture and not capture.done():
                    # 취소해도 LiveKit에서 처리 중인 프레임이 끝나기 전에는 다시 쓸 수 없다.
                    await asyncio.wait({capture})
                    source.clear_queue()


class LiveKitOutput:
    def __init__(self, sources: Mapping[str, rtc.AudioSource]) -> None:
        self._sources = sources
        self._mixes: dict[rtc.AudioSource, tuple[_Mix, asyncio.Task[None]]] = {}

    async def __call__(
        self, listener_id: str, request: TtsRequest, pcm: bytes | SpeechAudio
    ) -> None:
        """아직 합성 중인 문장은 `SpeechAudio`로 받아 조각이 붙는 대로 이어서 보낸다."""
        source = self._sources.get(listener_id)
        if source is None or listener_id == request.participant_id:
            raise ValueError("청자 전용 트랙이 없습니다.")
        if source.sample_rate != SAMPLE_RATE_HZ or source.num_channels != 1:
            raise ValueError("통역 트랙은 24kHz 모노여야 합니다.")
        if isinstance(pcm, SpeechAudio):
            audio = pcm
        else:
            audio = SpeechAudio()
            audio.append(pcm)
            audio.end(complete=True)
        if not audio.pcm or len(audio.pcm) % 2:
            raise ValueError("16비트 음성 데이터가 올바르지 않습니다.")

        # 재접속한 청자의 새 트랙에 이전 세션의 음성이 섞이지 않도록 소스별로 나눈다.
        while (entry := self._mixes.get(source)) and entry[1].cancelling():
            await asyncio.wait({entry[1]})
            if self._mixes.get(source) is entry:
                del self._mixes[source]
        if self._sources.get(listener_id) is not source:
            raise RuntimeError("송출 중에 청자 트랙이 변경되었습니다.")
        if entry is None or entry[1].done():
            mix = _Mix()
            task = asyncio.create_task(
                mix.run(source, lambda: self._sources.get(listener_id) is source)
            )
            entry = self._mixes[source] = mix, task
        mix, task = entry
        done = asyncio.get_running_loop().create_future()
        mix.streams[done] = reader = _Reader(audio)
        audio.readers.add(mix.changed)
        mix.changed.set()
        try:
            await done
        finally:
            mix.streams.pop(done, None)
            if not any(item.audio is audio for item in mix.streams.values()):
                audio.readers.discard(mix.changed)
            if reader.gaps:
                logger.info(
                    "통역음이 재생 중에 끊겼습니다: utterance_id=%s count=%d total_ms=%d",
                    request.utterance_id,
                    reader.gaps,
                    round(reader.gap_seconds * 1000),
                )
            if not mix.streams and self._mixes.get(source) is entry:
                if not task.done():
                    task.cancel()
                    source.clear_queue()
                    await asyncio.wait({task})
                if self._mixes.get(source) is entry:
                    del self._mixes[source]
