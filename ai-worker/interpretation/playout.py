"""청자 전용 LiveKit 트랙에 송출한다. 트랙 게시와 구독 권한은 통화 워커가 맡는다."""

import asyncio
from collections.abc import Callable, Mapping

import av
import numpy as np
from livekit import rtc

from interpretation import diagnostics
from interpretation.stages.tts import SpeechStream, TtsRequest

SAMPLE_RATE_HZ = 24_000
_FRAME_SAMPLES = SAMPLE_RATE_HZ // 50
_FRAME_BYTES = _FRAME_SAMPLES * 2
_POLL_SECONDS = 0.01

# 통역음 트랙 하나를 가리킨다. (듣는 사람 ID, 말한 사람 ID)
type TrackKey = tuple[str, str]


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


class _Voice:
    """한 청자가 통역음 하나를 어디까지 들었는지 기억한다."""

    def __init__(self, speech: SpeechStream) -> None:
        self._speech = speech
        self._position = 0
        self.trace = diagnostics.current.get()

    @property
    def finished(self) -> bool:
        speech = self._speech
        return speech.failed or (speech.ended and self._position >= len(speech.pcm))

    @property
    def waiting(self) -> bool:
        """아직 합성 중이라 한 프레임을 채울 소리가 없다."""
        return not self._speech.ended and (len(self._speech.pcm) - self._position < _FRAME_BYTES)

    def read(self) -> bytes:
        if self.waiting or self.finished:
            return bytes(_FRAME_BYTES)
        start = self._position
        self._position += _FRAME_BYTES
        return bytes(self._speech.pcm[start : self._position]).ljust(_FRAME_BYTES, b"\0")


class _Mix:
    """트랙마다 송출 작업 하나만 LiveKit 버퍼에 쓴다. 겹친 음성은 프레임 경계에서 섞는다."""

    def __init__(self) -> None:
        self.streams: dict[asyncio.Future[None], _Voice] = {}

    async def run(self, source: rtc.AudioSource, current: Callable[[], bool]) -> None:
        capture = None
        try:
            while self.streams:
                if not current():
                    raise RuntimeError("송출 중에 청자 트랙이 변경되었습니다.")
                waiting = [voice.waiting for voice in self.streams.values()]
                # 뒷부분이 늦으면 버퍼가 빌 때까지 기다린다. 다른 화자의 말은 끊지 않는다.
                if all(waiting) or (any(waiting) and source.queued_duration > _POLL_SECONDS * 2):
                    await asyncio.sleep(_POLL_SECONDS)
                    continue
                # 대기용 무음이나 capture 도중 합류한 다른 발화는 포함하지 않는다.
                first = [
                    v for v in self.streams.values() if v.trace and not v.waiting and not v.finished
                ]
                for v in first:
                    v.trace.mark("capture_start_at_ms")
                parts = [voice.read() for voice in self.streams.values() if not voice.finished]
                if parts:
                    capture = asyncio.ensure_future(source.capture_frame(_mix_frame(parts)))
                    await asyncio.shield(capture)
                    for v in first:
                        v.trace.mark("first_frame_accepted_at_ms")
                        v.trace = None
                finished = [done for done, voice in self.streams.items() if voice.finished]
                if len(finished) == len(self.streams):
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
    def __init__(self, sources: Mapping[TrackKey, rtc.AudioSource]) -> None:
        self._sources = sources
        self._mixes: dict[rtc.AudioSource, tuple[_Mix, asyncio.Task[None]]] = {}

    async def __call__(
        self, listener_id: str, request: TtsRequest, pcm: bytes | SpeechStream
    ) -> None:
        """합성 중인 통역음은 뒷부분을 이어 받으며 보낸다. 합성이 실패하면 거기서 멈춘다."""
        key = listener_id, request.participant_id
        source = self._sources.get(key)
        if source is None or listener_id == request.participant_id:
            raise ValueError("이 화자의 말을 청자에게 보낼 트랙이 없습니다.")
        if source.sample_rate != SAMPLE_RATE_HZ or source.num_channels != 1:
            raise ValueError("통역 트랙은 24kHz 모노여야 합니다.")
        speech = pcm if isinstance(pcm, SpeechStream) else SpeechStream(pcm)
        if speech is not pcm:
            speech.end()
        if not speech.pcm or len(speech.pcm) % 2:
            raise ValueError("16비트 음성 데이터가 올바르지 않습니다.")

        # 재접속한 청자의 새 트랙에 이전 세션의 음성이 섞이지 않도록 소스별로 나눈다.
        while (entry := self._mixes.get(source)) and entry[1].cancelling():
            await asyncio.wait({entry[1]})
            if self._mixes.get(source) is entry:
                del self._mixes[source]
        if self._sources.get(key) is not source:
            raise RuntimeError("송출 중에 청자 트랙이 변경되었습니다.")
        if entry is None or entry[1].done():
            mix = _Mix()
            task = asyncio.create_task(mix.run(source, lambda: self._sources.get(key) is source))
            entry = self._mixes[source] = mix, task
        mix, task = entry
        done = asyncio.get_running_loop().create_future()
        mix.streams[done] = _Voice(speech)
        try:
            await done
        finally:
            mix.streams.pop(done, None)
            if not mix.streams and self._mixes.get(source) is entry:
                if not task.done():
                    task.cancel()
                    source.clear_queue()
                    await asyncio.wait({task})
                if self._mixes.get(source) is entry:
                    del self._mixes[source]
