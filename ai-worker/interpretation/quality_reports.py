"""발화마다 나온 통역 결과와 걸린 시간, 통역 확인 요청에 쓸 글을 모아 API 서버로 보낸다.

음성은 보내지 않고, 글은 품질 기록과 섞지 않는다. 글은 API 서버가 최대 30분만 둔다.
통역은 전송을 기다리지 않는다. API 서버가 멈춰도 `add`는 바로 끝나고, 못 보낸 기록은 메모리에 둔다.
"""

import asyncio
import logging
import time
import uuid
from collections.abc import Collection
from datetime import UTC, datetime, timedelta
from itertools import islice

import aiohttp

from interpretation.latency import Latency, Outcome

logger = logging.getLogger(__name__)

# 마지막 사람이 나가면 방이 지워지고 API 서버는 없는 방의 기록을 버린다. 방이 끝날 때 모아 보내지
# 않고 통화 중에 자주 보낸다.
SEND_INTERVAL_SECONDS = 1
TIMEOUT_SECONDS = 2
# API 서버가 오래 멈추면 오래된 기록부터 버린다.
MAX_PENDING = 500
MAX_BATCH = 50
# 필수 동의에 적은 보관 시간이다. 그동안 보내지 못한 글은 서버도 받지 않으므로 메모리에서 지운다.
TEXT_LIFETIME = timedelta(minutes=30)


class QualityReports:
    def __init__(self, session: aiohttp.ClientSession, api_base_url: str, token: str) -> None:
        self._session = session
        self._url = api_base_url.rstrip("/") + "/internal/ai-events"
        self._token = token
        self._enabled = len(token) >= 32
        # 다시 보낼 때도 같은 `event_id`를 쓴다. API 서버가 이 값으로 중복을 거른다.
        self._pending: dict[str, dict[str, object]] = {}
        self._failing = False
        if not self._enabled:
            logger.warning("워커 토큰이 없어 통역 품질 기록을 보내지 않습니다")

    def add(self, room_id: str, latency: Latency, outcome: Outcome, total_ms: int | None) -> None:
        now = datetime.now(UTC)
        ended_at = now - timedelta(seconds=time.monotonic() - latency.ended_at)
        self._add(
            "quality.recorded",
            room_id,
            now,
            {
                "utterance_id": latency.utterance_id,
                "source_lang": latency.source_lang,
                "target_lang": latency.target_lang,
                "speech_ended_at": _utc(ended_at),
                "endpoint_detected_at": _utc(ended_at + timedelta(milliseconds=latency.endpoint)),
                "stage_ms": {
                    "stt": latency.stt,
                    "translation": latency.translate,
                    "tts": latency.tts,
                },
                "total_ms": total_ms,
                "result": outcome,
                "failed_stage": latency.failed_stage,
                "audio_ms": latency.audio_ms,
                "voice": latency.voice,
            },
        )

    def add_playback(self, room_id: str, output_at: float, data: dict[str, object]) -> None:
        """청자 기기에서 잰 값을 보낸다. `output_at`은 송출을 시작한 `time.monotonic()` 값이다."""
        sent_at = datetime.now(UTC) - timedelta(seconds=time.monotonic() - output_at)
        self._add("playback.recorded", room_id, sent_at, data)

    def add_utterance(
        self,
        room_id: str,
        utterance_id: str,
        participant_id: str,
        started_at: float,
        source_lang: str,
        source_text: str,
        translations: dict[str, str],
        listeners: dict[str, str],
    ) -> None:
        """번역을 마친 말의 글을 보낸다. 로그에는 남기지 않는다.

        `started_at`은 `time.monotonic()` 값이다. 서버가 이 시각으로 말하기 전에 동의했는지 본다.
        """
        now = datetime.now(UTC)
        self._add(
            "utterance.finalized",
            room_id,
            now,
            {
                "utterance_id": utterance_id,
                "participant_id": participant_id,
                "started_at": _utc(now - timedelta(seconds=time.monotonic() - started_at)),
                "source_lang": source_lang,
                "source_text": source_text,
                "translations": translations,
                "listeners": listeners,
            },
        )

    def forget_texts(self, staying: Collection[str]) -> None:
        """나간 사람의 보내지 못한 글을 지운다. 품질 기록에는 글이 없어 그대로 보낸다."""
        for event_id, event in list(self._pending.items()):
            data = event["data"]
            if (
                event["type"] == "utterance.finalized"
                and isinstance(data, dict)
                and data["participant_id"] not in staying
            ):
                del self._pending[event_id]

    def _add(self, event_type: str, room_id: str, now: datetime, data: dict[str, object]) -> None:
        if not self._enabled:
            return
        if len(self._pending) >= MAX_PENDING:
            # 통역 확인에 쓸 글보다 지연 기록을 먼저 버린다. 기록은 발화와 청자마다 쌓여 훨씬 많다.
            records = (i for i, e in self._pending.items() if e["type"] != "utterance.finalized")
            del self._pending[next(records, next(iter(self._pending)))]
        event_id = f"e_{uuid.uuid4().hex}"
        self._pending[event_id] = {
            "event_id": event_id,
            "type": event_type,
            "room_id": room_id,
            "at": _utc(now),
            "data": data,
        }

    async def run(self) -> None:
        """취소할 때까지 끝나지 않는다."""
        while True:
            await asyncio.sleep(SEND_INTERVAL_SECONDS)
            await self._send_pending()

    async def close(self) -> None:
        """방을 나온 뒤 남은 기록을 한 번 더 보낸다. 오래 걸리면 포기한다."""
        try:
            async with asyncio.timeout(TIMEOUT_SECONDS):
                await self._send_pending()
        except TimeoutError:
            pass  # 아래에서 남은 건수를 남긴다.
        if self._pending:
            logger.warning("보내지 못한 통역 품질 기록: %d건", len(self._pending))

    async def _send_pending(self) -> None:
        oldest = _utc(datetime.now(UTC) - TEXT_LIFETIME)
        for event_id, event in list(self._pending.items()):
            if event["type"] == "utterance.finalized" and str(event["at"]) < oldest:
                del self._pending[event_id]
        while self._pending:
            if not await self._send(list(islice(self._pending.values(), MAX_BATCH))):
                return

    async def _send(self, events: list[dict[str, object]]) -> bool:
        """처리가 끝났으면 참이다. 거짓이면 기록을 남겨 두고 다음 차례에 다시 보낸다."""
        status = await self._post(events)
        if status in (401, 403):
            # 다시 보내도 같은 답을 받는다.
            logger.error("워커 토큰이 거절되어 통역 품질 기록을 그만 보냅니다: status=%d", status)
            self._enabled = False
            self._pending.clear()
            return False
        if status is None or (status >= 500 and status != 501):
            if status and not self._failing:
                logger.warning("통역 품질 기록을 보내지 못해 다시 시도합니다: status=%d", status)
            self._failing = True
            return False
        if self._failing:
            logger.info("통역 품질 기록 전송이 다시 됩니다")
            self._failing = False
        if status >= 300:
            if len(events) > 1:
                # 하나라도 형식이 틀리면 묶음 전체가 거절된다. 하나씩 보내 틀린 것만 버린다.
                for event in events:
                    # 묶음을 보내는 사이 화자가 나가 지운 글은 다시 보내지 않는다.
                    if event["event_id"] in self._pending and not await self._send([event]):
                        return False
                return True
            logger.error(
                "거절된 통역 품질 기록을 버립니다: status=%d event_id=%s",
                status,
                events[0]["event_id"],
            )
        for event in events:
            self._pending.pop(event["event_id"], None)
        return True

    async def _post(self, events: list[dict[str, object]]) -> int | None:
        try:
            async with (
                asyncio.timeout(TIMEOUT_SECONDS),
                self._session.post(
                    self._url,
                    json={"events": events},
                    headers={"Authorization": "Bearer " + self._token},
                    allow_redirects=False,
                ) as response,
            ):
                return response.status
        except Exception as error:  # noqa: BLE001 - 예외가 새면 워커가 방에서 나가 통역이 멈춘다.
            if not self._failing:
                logger.warning(
                    "통역 품질 기록을 보내지 못해 다시 시도합니다: %s", type(error).__name__
                )
            return None


def _utc(moment: datetime) -> str:
    return moment.isoformat(timespec="milliseconds").replace("+00:00", "Z")
