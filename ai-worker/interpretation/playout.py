"""청자 전용 LiveKit 트랙에 송출한다. 트랙 게시와 구독 권한은 통화 워커가 맡는다."""

import asyncio
from collections.abc import Callable, Mapping

import av
import numpy as np
from livekit import rtc

from interpretation.stages.tts import TtsRequest

SAMPLE_RATE_HZ = 24_000
_FRAME_SAMPLES = SAMPLE_RATE_HZ // 50
_FRAME_BYTES = _FRAME_SAMPLES * 2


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


class _Mix:
    """청자별 송출 작업 하나만 LiveKit 버퍼에 쓰고 화자는 프레임 경계에서 합류한다."""

    def __init__(self) -> None:
        self.streams: dict[asyncio.Future[None], memoryview] = {}

    async def run(self, source: rtc.AudioSource, current: Callable[[], bool]) -> None:
        capture = None
        try:
            while self.streams:
                if not current():
                    raise RuntimeError("송출 중에 청자 트랙이 변경되었습니다.")
                parts = []
                finished = []
                for done, pcm in self.streams.items():
                    parts.append(bytes(pcm[:_FRAME_BYTES]).ljust(_FRAME_BYTES, b"\0"))
                    self.streams[done] = pcm[_FRAME_BYTES:]
                    if not self.streams[done]:
                        finished.append(done)
                capture = asyncio.ensure_future(source.capture_frame(_mix_frame(parts)))
                await asyncio.shield(capture)
                if not any(self.streams.values()):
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

    async def __call__(self, listener_id: str, request: TtsRequest, pcm: bytes) -> None:
        source = self._sources.get(listener_id)
        if source is None or listener_id == request.participant_id:
            raise ValueError("청자 전용 트랙이 없습니다.")
        if source.sample_rate != SAMPLE_RATE_HZ or source.num_channels != 1:
            raise ValueError("통역 트랙은 24kHz 모노여야 합니다.")
        if not pcm or len(pcm) % 2:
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
        mix.streams[done] = memoryview(pcm)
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
