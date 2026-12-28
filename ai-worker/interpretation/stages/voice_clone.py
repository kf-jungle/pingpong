"""등록한 화자의 복제음을 합성하고 첫 재생 전 실패만 기본음으로 대체한다."""

import asyncio
import json
import re
import time
from collections import defaultdict
from collections.abc import Awaitable, Callable
from contextlib import aclosing
from dataclasses import dataclass, replace
from typing import Never, Protocol, Self
from urllib.parse import urlsplit

import aiohttp

from interpretation.room_snapshot import RoomSnapshot
from interpretation.stages.qwen_speech import QwenSpeech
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


class _HeldUntilConfirmed:
    """합성하는 사이 나갔거나 동의를 거뒀는지 첫 소리 직전에 확인하고 그때까지 조각을 모아 둔다."""

    def __init__(
        self, confirm: Callable[[], Awaitable[bool]], emit: Callable[[bytes], None]
    ) -> None:
        self._confirm = confirm
        self._emit = emit
        self._held: list[bytes] = []
        self._opening: asyncio.Task[None] | None = None

    async def __aenter__(self) -> Self:
        return self

    async def __aexit__(self, *_: object) -> None:
        if self._opening:
            self._opening.cancel()
            await asyncio.gather(self._opening, return_exceptions=True)

    def append(self, pcm: bytes) -> None:
        if self._opening and self._opening.done():
            self._opening.result()  # 확인에 실패했으면 합성도 멈춘다.
            self._emit(pcm)
            return
        self._held.append(pcm)
        if self._opening is None:
            self._opening = asyncio.create_task(self._open())

    async def _open(self) -> None:
        if not await self._confirm():
            raise InactiveSpeaker
        for pcm in self._held:
            self._emit(pcm)

    async def release(self) -> None:
        """합성이 확인보다 먼저 끝났으면 남은 조각이 나갈 때까지 기다린다."""
        if self._opening is None:
            raise ValueError("기본음이 비어 있습니다.")
        await self._opening


@dataclass
class _SpeakerAccess:
    denied: bool = False
    revocations: int = 0

    def deny(self) -> Never:
        self.denied = True
        self.revocations += 1
        raise InactiveSpeaker


class VoiceClones:
    """방 단위로 생성한다. 녹음, 특징값, 준비 여부는 워커에 저장하지 않는다."""

    def __init__(
        self,
        room_id: str,
        session: aiohttp.ClientSession,
        api_base_url: str,
        token: str,
        *,
        speech: QwenSpeech | None = None,
    ) -> None:
        self._room_id = room_id
        self._session = session
        self._url = api_base_url.rstrip("/") + "/internal/voice-clones"
        self._token = token
        self._access: defaultdict[str, _SpeakerAccess] = defaultdict(_SpeakerAccess)
        self.speech = speech or QwenSpeech(session)

    def guard_original(
        self, participant_id: str, allowed: Callable[[str], bool]
    ) -> Callable[[str], bool]:
        """발화 시작 때 워커의 청자별 허용 조건을 감싸 OriginalAudio.allowed로 넘긴다."""
        access = self._access[participant_id]
        if access.denied:
            return lambda _: False
        revocations = access.revocations

        def permits(listener_id: str) -> bool:
            # 다시 허용돼도 거부 전에 녹음한 원음은 대기열에서 되살리지 않는다.
            return access.revocations == revocations and allowed(listener_id)

        return permits

    def _speaker(self, participant_id: str, sample_id: str | None) -> dict[str, str | None]:
        return {
            "room_id": self._room_id,
            "participant_id": participant_id,
            "voice_sample_id": sample_id,
        }

    async def _check(self, participant_id: str, sample_id: str | None, timeout_ms: int) -> bool:
        access = self._access[participant_id]
        revocations = access.revocations
        try:
            async with (
                asyncio.timeout(min(150, timeout_ms) / 1000),
                self._session.post(
                    self._url + "/check",
                    json=self._speaker(participant_id, sample_id),
                    headers={"Authorization": "Bearer " + self._token},
                    allow_redirects=False,
                    raise_for_status=False,
                ) as response,
            ):
                status = response.status
                if status == 403:
                    access.deny()
        except (TimeoutError, aiohttp.ClientConnectionError):
            status = None
        except (aiohttp.ClientError, ValueError):
            return False
        # 403 이후에 시작한 확인만 차단을 풀 수 있다.
        if access.revocations != revocations:
            raise InactiveSpeaker
        if status == 204:
            access.denied = False
        return not access.denied and (sample_id is None or status == 204)

    async def ready_ids(
        self, participant_id: str, sample_id: str | None, *, timeout_ms: int
    ) -> set[str]:
        if not sample_id or len(self._token) < 32 or timeout_ms <= 0:
            return set()
        return {sample_id} if await self._check(participant_id, sample_id, timeout_ms) else set()

    async def _active(self, participant_id: str, timeout_ms: int) -> bool:
        if not self._token:
            return True
        return len(self._token) >= 32 and await self._check(participant_id, None, timeout_ms)

    async def _reference(self, participant_id: str, sample_id: str) -> str:
        async with (
            asyncio.timeout(0.15),
            self._session.post(
                self._url + "/reference",
                json=self._speaker(participant_id, sample_id),
                headers={"Authorization": "Bearer " + self._token, "Accept-Encoding": "identity"},
                allow_redirects=False,
                raise_for_status=False,
                auto_decompress=False,
            ) as response,
        ):
            if response.status == 403:
                self._access[participant_id].deny()
            if response.status != 200 or response.content_type != "application/json":
                raise ValueError("복제용 화자 조회 실패")
            body = bytearray()
            async for chunk in response.content.iter_chunked(4096):
                body.extend(chunk)
                if len(body) > 16384:
                    raise ValueError("녹음 주소 응답 크기 초과")
            data = json.loads(body)
        if not isinstance(data, dict) or len(data) != 1:
            raise ValueError("화자 응답은 하나의 입력만 허용합니다.")
        if "voice" in data:
            name = data["voice"]
            if not isinstance(name, str) or not re.fullmatch(r"pp_[a-f0-9]{32}", name):
                raise ValueError("등록 화자 이름이 올바르지 않습니다.")
            return name
        url = data.get("ref_audio")
        if not isinstance(url, str):
            raise ValueError("녹음 주소 누락")
        parts = urlsplit(url)
        if (
            parts.scheme != "https"
            or not parts.hostname
            or not parts.hostname.endswith(".s3.ap-northeast-2.amazonaws.com")
            or parts.username is not None
            or parts.port
            or parts.fragment
            or not parts.query
            or parts.path != "/voice-staging/" + sample_id
        ):
            raise ValueError("기준 녹음의 주소가 올바르지 않습니다.")
        return url

    async def _clone(
        self, request: TtsRequest, sample_id: str, emit: Callable[[bytes], None]
    ) -> None:
        access = self._access[request.participant_id]
        revocations = access.revocations
        if access.denied and not await self.ready_ids(
            request.participant_id, sample_id, timeout_ms=150
        ):
            raise ValueError("복제 권한을 확인할 수 없습니다.")
        reference = await self._reference(request.participant_id, sample_id)
        # 조회가 늦는 사이 다른 언어에서 철회됐다면 GPU로 번역문도 보내지 않는다.
        if access.denied or access.revocations != revocations:
            raise InactiveSpeaker
        async with aclosing(
            self.speech.clone(request.text, request.target_lang, reference)
        ) as stream:
            async for chunk in stream:
                if access.revocations != revocations:
                    raise InactiveSpeaker
                if not await self.ready_ids(request.participant_id, sample_id, timeout_ms=150):
                    raise ValueError("복제 권한을 확인할 수 없습니다.")
                emit(chunk)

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
            try:
                ready = await self.ready_ids(
                    translation.participant_id, sample, timeout_ms=min(150, timeout_ms // 4)
                )
            except InactiveSpeaker:
                return None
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
        """PP-17과 같은 재생 콜백을 쓴다. 재생을 시작한 뒤에는 절대 재시도하지 않는다.

        제한 시간은 첫 조각까지만 잰다. 그 뒤에 조각이 멈췄는지는 재생기가 판단한다.
        """
        start = time.monotonic()

        def elapsed() -> int:
            return round((time.monotonic() - start) * 1000)

        sample = request.voice_sample_id
        access = self._access[request.participant_id]
        revocations = access.revocations
        first_ms = None
        error = None

        def check_revoked() -> None:
            # 같은 화자의 다른 언어 합성에서 먼저 403을 받았을 수도 있다.
            if access.denied or access.revocations != revocations:
                raise InactiveSpeaker

        def emit(pcm: bytes) -> None:
            nonlocal first_ms
            check_revoked()
            if first_ms is None:
                if elapsed() >= timeout_ms or limit.expired():
                    raise TimeoutError
                first_ms = elapsed()
                limit.reschedule(None)
            play(pcm)

        try:
            async with asyncio.timeout(timeout_ms / 1000) as limit:
                if timeout_ms <= 0:
                    raise TimeoutError
                if sample and len(self._token) >= 32:
                    reserve_ms = min(500, timeout_ms // 3) if timeout_ms >= 150 else 0
                    try:
                        # 첫 조각까지만 기본음 시간을 남긴다.
                        async with asyncio.timeout((timeout_ms - reserve_ms) / 1000) as first:

                            def forward(pcm: bytes) -> None:
                                if first_ms is None:
                                    first.reschedule(None)
                                emit(pcm)

                            await self._clone(request, sample, forward)
                    except (TimeoutError, aiohttp.ClientError, ValueError):
                        if first_ms is not None:
                            raise
                if first_ms is None:
                    # 이전 발화의 대체 요청으로 철회 이후의 권한을 다시 열지 않는다.
                    if access.revocations != revocations or not await self._active(
                        request.participant_id, (timeout_ms - elapsed()) // 4
                    ):
                        raise InactiveSpeaker
                    remaining = timeout_ms - elapsed()
                    if remaining <= 0:
                        raise TimeoutError

                    async def confirm() -> bool:
                        return access.revocations == revocations and await self._active(
                            request.participant_id, (timeout_ms - elapsed()) // 2
                        )

                    async with _HeldUntilConfirmed(confirm, emit) as output:
                        result = await default(
                            replace(request, voice_sample_id=None),
                            output.append,
                            timeout_ms=remaining,
                        )
                        if result.error_code:
                            return replace(result, duration_ms=elapsed())
                        await output.release()
                check_revoked()  # 마지막 조각을 넘긴 뒤 거부됐으면 다음 emit이 없다.
        except TimeoutError:
            error = "TTS_TIMEOUT" if first_ms is None else "TTS_FAILED"
        except (InactiveSpeaker, aiohttp.ClientError, OSError, ValueError):
            error = "TTS_FAILED"
        return TtsResult(
            request.utterance_id,
            request.participant_id,
            request.target_lang,
            24000 if not error else None,
            request.is_urgent,
            request.is_cancel,
            elapsed() if error else first_ms,
            error,
        )
