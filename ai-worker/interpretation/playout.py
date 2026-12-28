"""청자 전용 LiveKit 트랙에 송출한다. 트랙 게시와 구독 권한은 통화 워커가 맡는다."""

import asyncio
from collections.abc import Mapping

from livekit import rtc

from interpretation.stages.tts import TtsRequest

SAMPLE_RATE_HZ = 24_000
_FRAME_SAMPLES = SAMPLE_RATE_HZ // 50
_FRAME_BYTES = _FRAME_SAMPLES * 2


class LiveKitOutput:
    def __init__(self, sources: Mapping[str, rtc.AudioSource]) -> None:
        self._sources = sources

    async def __call__(self, listener_id: str, request: TtsRequest, pcm: bytes) -> None:
        source = self._sources.get(listener_id)
        if source is None or listener_id == request.participant_id:
            raise ValueError("청자 전용 트랙이 없습니다.")
        if source.sample_rate != SAMPLE_RATE_HZ or source.num_channels != 1:
            raise ValueError("통역 트랙은 24kHz 모노여야 합니다.")
        if not pcm or len(pcm) % 2:
            raise ValueError("16비트 음성 데이터가 올바르지 않습니다.")

        # 한 발화가 끝나기 전에는 다음 발화를 넣지 않아 취소 시 해당 음성만 지운다.
        completed = False
        capture = None
        try:
            for offset in range(0, len(pcm), _FRAME_BYTES):
                if self._sources.get(listener_id) is not source:
                    raise RuntimeError("송출 중에 청자 트랙이 변경되었습니다.")
                data = pcm[offset : offset + _FRAME_BYTES].ljust(_FRAME_BYTES, b"\0")
                frame = rtc.AudioFrame(data, SAMPLE_RATE_HZ, 1, _FRAME_SAMPLES)
                # 우리 쪽 대기를 취소해도 LiveKit은 프레임을 계속 처리한다.
                capture = asyncio.ensure_future(source.capture_frame(frame))
                await asyncio.shield(capture)
            await source.wait_for_playout()
            completed = True
        finally:
            if not completed:
                source.clear_queue()
                if capture and not capture.done():
                    # 끝나기 전에 다음 발화를 넣으면 LiveKit이 오류를 내고 워커가 방에서 나간다.
                    await asyncio.wait({capture})
                    source.clear_queue()
