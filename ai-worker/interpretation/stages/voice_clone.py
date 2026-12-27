"""등록한 화자의 복제음을 합성하고 첫 재생 전 실패만 기본음으로 대체한다."""

import asyncio
import struct
import time
from collections.abc import Callable
from dataclasses import replace
from typing import Protocol

import aiohttp

from interpretation.room_snapshot import RoomSnapshot
from interpretation.stages.translation import TranslationResult
from interpretation.stages.tts import TtsRequest, TtsResult


class SpeakerRequestBuilder(Protocol):
    def __call__(
        self,
        translation: TranslationResult,
        snapshot: RoomSnapshot,
        *,
        sequence: int,
        ready_voice_sample_ids: set[str],
    ) -> TtsRequest | None: ...


class DefaultSynthesizer(Protocol):
    async def __call__(
        self, request: TtsRequest, play: Callable[[bytes], None], *, timeout_ms: int
    ) -> TtsResult: ...


class InactiveSpeaker(Exception):
    """퇴장했거나 AI 처리에 동의하지 않은 화자다."""


class VoiceClones:
    """방 단위로 생성한다. 녹음, 특징값, 준비 여부는 워커에 저장하지 않는다."""

    def __init__(
        self, room_id: str, session: aiohttp.ClientSession, api_base_url: str, token: str
    ) -> None:
        self._room_id = room_id
        self._session = session
        self._url = api_base_url.rstrip("/") + "/internal/voice-clones"
        self._token = token

    def _speaker(self, participant_id: str, sample_id: str | None) -> dict[str, str | None]:
        return {
            "room_id": self._room_id,
            "participant_id": participant_id,
            "voice_sample_id": sample_id,
        }

    async def ready_ids(
        self, participant_id: str, sample_id: str | None, *, timeout_ms: int
    ) -> set[str]:
        """PP-17의 ready_voice_sample_ids에 전달한다. 장애나 권한 회수 시 기본음을 고른다."""
        if not sample_id or len(self._token) < 32 or timeout_ms <= 0:
            return set()
        try:
            async with (
                asyncio.timeout(timeout_ms / 1000),
                self._session.post(
                    self._url + "/check",
                    json=self._speaker(participant_id, sample_id),
                    headers={"Authorization": "Bearer " + self._token},
                    allow_redirects=False,
                ) as response,
            ):
                return {sample_id} if response.status == 204 else set()
        except (TimeoutError, aiohttp.ClientError, ValueError):
            return set()

    async def _active(self, participant_id: str) -> bool:
        # 설정이 비어 있는 기본음 전용 환경과 토큰 설정 오류를 구분한다.
        if not self._token:
            return True
        if len(self._token) < 32:
            return False
        try:
            async with self._session.post(
                self._url + "/check",
                json=self._speaker(participant_id, None),
                headers={"Authorization": "Bearer " + self._token},
                allow_redirects=False,
            ) as response:
                return response.status == 204
        except (aiohttp.ClientError, ValueError):
            return False

    async def _clone(self, request: TtsRequest, sample_id: str) -> bytes:
        async with self._session.post(
            self._url + "/synthesize",
            json={
                "speaker": self._speaker(request.participant_id, sample_id),
                "target_lang": request.target_lang,
                "text": request.text,
            },
            headers={"Authorization": "Bearer " + self._token, "Accept-Encoding": "identity"},
            allow_redirects=False,
            auto_decompress=False,
        ) as response:
            if response.status == 403:
                raise InactiveSpeaker
            if response.status != 200 or response.content_type != "audio/wav":
                raise ValueError("복제 응답을 확인할 수 없습니다.")
            if response.headers.get("Content-Encoding", "identity").lower() != "identity":
                raise ValueError("압축된 합성 응답은 재생할 수 없습니다.")
            if response.content_length is None or not 44 < response.content_length <= 1440044:
                raise ValueError("복제 응답 크기가 올바르지 않습니다.")
            data = await response.read()
        # 서버의 VoiceAudio.playback과 같은 고정 WAV 형식만 허용한다.
        size = len(data) - 44
        header = struct.pack(
            "<4sI8sIHHIIHH4sI",
            b"RIFF",
            size + 36,
            b"WAVEfmt ",
            16,
            1,
            1,
            24000,
            48000,
            2,
            16,
            b"data",
            size,
        )
        if size % 2 or data[:44] != header:
            raise ValueError("지원하지 않는 합성 음성 형식입니다.")
        pcm = data[44:]
        if not any(pcm):
            raise ValueError("합성 음성이 무음입니다.")
        return pcm

    async def synthesize_translation(
        self,
        translation: TranslationResult,
        snapshot: RoomSnapshot,
        play: Callable[[bytes], None],
        *,
        sequence: int,
        build_request: SpeakerRequestBuilder,
        default: DefaultSynthesizer,
        timeout_ms: int,
    ) -> TtsResult | None:
        """PP-15 확정 번역과 PP-17 화자 선택을 연결한다. 조회와 합성은 제한 시간을 공유한다."""
        started = time.monotonic()
        if (
            snapshot.room_id != self._room_id
            or translation.error_code
            or not translation.text.strip()
        ):
            return None
        participant = snapshot.participants.get(translation.participant_id)
        if participant is None or participant.get("ai_processing_consent") is False:
            return None
        sample = participant.get("voice_sample_id")
        ready = set()
        if participant.get("voice_clone_on") is True and isinstance(sample, str):
            # 준비 여부를 확인할 수 없는 경우 기본음 합성을 위한 시간을 남긴다.
            ready = await self.ready_ids(
                translation.participant_id, sample, timeout_ms=min(150, timeout_ms // 4)
            )
        try:
            request = build_request(
                translation, snapshot, sequence=sequence, ready_voice_sample_ids=ready
            )
        except ValueError:
            # 방 정보 갱신 중 기본 목소리를 결정할 수 없으면 이 발화만 건너뛴다.
            return None
        if request is None:
            return None
        elapsed = round((time.monotonic() - started) * 1000)
        result = await self.synthesize(
            request, play, default=default, timeout_ms=timeout_ms - elapsed
        )
        return replace(result, duration_ms=elapsed + result.duration_ms)

    async def synthesize(
        self,
        request: TtsRequest,
        play: Callable[[bytes], None],
        *,
        default: DefaultSynthesizer,
        timeout_ms: int,
    ) -> TtsResult:
        """PP-17과 같은 재생 콜백을 쓴다. 재생을 시작한 뒤에는 절대 재시도하지 않는다."""
        start = time.monotonic()

        def elapsed() -> int:
            return round((time.monotonic() - start) * 1000)

        sample = request.voice_sample_id
        pcm = None
        error = None
        try:
            async with asyncio.timeout(timeout_ms / 1000):
                if timeout_ms <= 0:
                    raise TimeoutError
                if sample and len(self._token) >= 32:
                    try:
                        # 복제 지연으로 전체 기한을 다 쓰지 않도록 기본음에 최대 0.5초를 남긴다.
                        reserve_ms = min(500, timeout_ms // 3) if timeout_ms >= 150 else 0
                        async with asyncio.timeout((timeout_ms - reserve_ms) / 1000):
                            audio = await self._clone(request, sample)
                            if await self.ready_ids(
                                request.participant_id,
                                sample,
                                timeout_ms=min(150, timeout_ms - elapsed()),
                            ):
                                pcm = audio
                    except (TimeoutError, aiohttp.ClientError, ValueError):
                        pcm = None
                if pcm is None:
                    # 복제 철회와 AI 처리 철회는 다르다. 기본음도 재생 전에 재실 여부를 확인한다.
                    if not await self._active(request.participant_id):
                        raise InactiveSpeaker
                    remaining = timeout_ms - elapsed()
                    if remaining <= 0:
                        raise TimeoutError
                    output: list[bytes] = []
                    result = await default(
                        replace(request, voice_sample_id=None), output.append, timeout_ms=remaining
                    )
                    if result.error_code:
                        return replace(result, duration_ms=elapsed())
                    if not await self._active(request.participant_id):
                        raise InactiveSpeaker
                    pcm = b"".join(output)
                if elapsed() >= timeout_ms:
                    raise TimeoutError
        except TimeoutError:
            error = "TTS_TIMEOUT"
        except (InactiveSpeaker, aiohttp.ClientError, OSError):
            error = "TTS_FAILED"
        if not error and pcm:
            play(pcm)
        elif not error:
            error = "TTS_FAILED"
        return TtsResult(
            request.utterance_id,
            request.participant_id,
            request.target_lang,
            24000 if not error else None,
            request.is_urgent,
            request.is_cancel,
            elapsed(),
            error,
        )
