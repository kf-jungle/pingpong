"""음성 명령의 답을 요청한 사람에게만 들려준다.

통역음과 달리 재생 번호를 쓰지 않아 다른 사람의 통역을 기다리게 하지 않는다.
"""

import asyncio
import logging
from collections import defaultdict
from collections.abc import Awaitable, Callable

from interpretation.listener_tracks import AGENT_ID, ListenerTracks
from interpretation.playout import LiveKitOutput
from interpretation.room_state import Participant
from interpretation.stages.tts import TtsRequest, TtsResult
from interpretation.voice_command import Reply

logger = logging.getLogger(__name__)

# 트랙을 처음 만들면 브라우저가 받기 시작할 때까지 앞부분이 들리지 않는다.
SUBSCRIBE_SECONDS = 2

type Synthesize = Callable[[TtsRequest, Callable[[bytes], None]], Awaitable[TtsResult]]


class AgentReplies:
    def __init__(
        self,
        tracks: ListenerTracks,
        output: LiveKitOutput,
        open_track: Callable[[str], Awaitable[None]],
        synthesize: Synthesize,
    ) -> None:
        self._tracks = tracks
        self._output = output
        self._open_track = open_track
        self._synthesize = synthesize
        # 한 사람에게 답이 겹치면 차례로 들려준다.
        self._locks: defaultdict[str, asyncio.Lock] = defaultdict(asyncio.Lock)

    async def prepare(self, listener_id: str) -> None:
        """답이 오기 전에 트랙을 미리 만든다."""
        try:
            await self._open_track(listener_id)
        except Exception as error:  # noqa: BLE001 - 예외가 새면 워커가 방에서 나가 통역이 멈춘다.
            logger.warning("음성 명령의 트랙을 만들지 못했습니다: %s", type(error).__name__)

    async def say(self, listener: Participant, reply: Reply) -> None:
        """실패하면 화면의 답으로만 확인한다. 화면에는 API 서버가 따로 보낸다."""
        listener_id = listener.participant_id
        # 네 명까지는 기본 목소리가 겹치지 않는다. 자기 목소리는 통역음으로 듣지 않으므로,
        # 그것으로 읽으면 팀원의 통역과 구별된다.
        request = TtsRequest(
            utterance_id="",
            participant_id=AGENT_ID,
            sequence=0,
            target_lang=reply.lang,
            text=reply.text,
            is_urgent=False,
            is_cancel=False,
            voice_sample_id=None,
            default_voice_id=listener.default_voice_id,
        )
        try:
            async with self._locks[listener_id]:
                await self._open_track(listener_id)
                pcm = bytearray()
                result = await self._synthesize(request, pcm.extend)
                if result.error_code:
                    logger.warning("음성 명령의 답을 합성하지 못했습니다: %s", result.error_code)
                    return
                await self._tracks.wait_subscribed((listener_id, AGENT_ID), SUBSCRIBE_SECONDS)
                await self._output(listener_id, request, bytes(pcm))
        except Exception as error:  # noqa: BLE001 - 예외가 새면 워커가 방에서 나가 통역이 멈춘다.
            # 듣는 사람이 나가거나 다시 연결해 트랙이 바뀐 경우도 여기로 온다.
            logger.warning("음성 명령의 답을 들려주지 못했습니다: %s", type(error).__name__)
