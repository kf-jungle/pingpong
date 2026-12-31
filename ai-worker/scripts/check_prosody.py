"""연결이나 녹음 없이 동시 발화와 3개 언어의 복제음 처리 비용을 비교한다."""

import asyncio
import time
from collections.abc import AsyncIterator
from dataclasses import dataclass

import numpy as np

from interpretation.stages.prosody.job import Analysis
from interpretation.stages.prosody.stream import RubberBandStretcher, correct
from interpretation.stages.tts import PlaybackInput


def tone(hz: int, rate: int, seconds: float) -> bytes:
    phase = np.arange(round(seconds * rate)) * (hz * 2 * np.pi / rate)
    values = np.sin(phase) + 0.2 * np.sin(2 * phase)
    return np.rint(values * 5500).astype("<i2").tobytes()


async def synthesis(pcm: bytes) -> AsyncIterator[bytes]:
    # 첫 응답 65ms, 이후 18ms마다 80ms 분량이 오는 고정 부하이다.
    # 소비가 잠시 늦어도 이미 합성한 조각은 도착한 것으로 간주한다.
    first = time.monotonic() + 0.065
    for index, start in enumerate(range(0, len(pcm), 3840)):
        await asyncio.sleep(max(0, first + 0.018 * index - time.monotonic()))
        yield pcm[start : start + 3840]


@dataclass
class Measurement:
    ready_ms: float
    corrected: bool
    interrupted: bool
    underrun: bool


async def render(pcm: bytes, job: Analysis | None) -> Measurement:
    start = time.monotonic()
    ready = None
    output = bytearray()
    underrun = False

    def receive(part: bytes) -> bool:
        nonlocal underrun
        now = time.monotonic()
        if ready is not None and now - ready > len(output) / 48000:
            underrun = True
        output.extend(part)
        return playback.ready(len(output), now)

    playback = PlaybackInput(receive)
    interrupted = False

    def processed(size: int) -> None:
        nonlocal interrupted
        if size == 0:
            interrupted = True
        playback.processed(size)

    task = job.start() if job else None
    async for chunk in correct(synthesis(pcm), task, processed):
        if chunk and playback(chunk) and ready is None:
            ready = time.monotonic()
    if not output:
        raise RuntimeError("빈 출력")
    if job is None and output != pcm:
        raise RuntimeError("기본 경로의 음성 변경")
    return Measurement(
        ((ready or time.monotonic()) - start) * 1000,
        output != pcm and not interrupted,
        interrupted,
        underrun,
    )


async def measure(speakers: int, languages: int, enabled: bool) -> None:
    source = [tone(100 + i * 50, 16_000, 2.1) for i in range(speakers)]
    pcm = [tone(220 + i * 3, 24_000, 1.6) for i in range(speakers)]
    results = []
    cpu = time.process_time()
    for _ in range(4):
        jobs = [Analysis(sound, "다 같이 출발하자", "ko") if enabled else None for sound in source]
        try:
            results.extend(
                await asyncio.gather(
                    *(render(pcm[i], jobs[i]) for i in range(speakers) for _ in range(languages))
                )
            )
        finally:
            for job in jobs:
                if job:
                    job.cancel()
    cost_ms = (time.process_time() - cpu) * 1000
    p50, p95 = np.percentile([x.ready_ms for x in results], [50, 95])
    print(
        f"화자 {speakers}명 × 언어 {languages}개, 보정 {'켬' if enabled else '끔'}, "
        f"보정 완료 {sum(x.corrected for x in results)}/{len(results)}, "
        f"처리 오류·시간 초과 {sum(x.interrupted for x in results)}건, "
        f"재생 중 버퍼 고갈 {sum(x.underrun for x in results)}건, "
        f"조각 누적 후 재생 가능 p50 {p50:.1f}ms, p95 {p95:.1f}ms, "
        f"스트림당 CPU {cost_ms / len(results):.1f}ms",
        flush=True,
    )


async def main() -> None:
    if not RubberBandStretcher:
        raise RuntimeError("이 환경에는 운율 보정 라이브러리가 없습니다.")
    for speakers, languages in [(1, 1), (2, 2), (6, 3), (10, 3)]:
        for enabled in (False, True):
            await measure(speakers, languages, enabled)


if __name__ == "__main__":
    asyncio.run(main())
