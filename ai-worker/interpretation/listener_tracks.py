"""듣는 사람마다, 말한 사람별로 통역음 트랙을 내보낸다. 형식은 `docs/api/livekit-audio.md`에 있다.

무엇을 언제 재생할지는 재생기(`playback.py`)가 정한다.
"""

import asyncio
from collections.abc import Set

from livekit import rtc

from interpretation.playout import SAMPLE_RATE_HZ, TrackKey


class ListenerTracks:
    def __init__(self, room: rtc.Room) -> None:
        self._room = room
        self._track_sids: dict[TrackKey, str] = {}
        # 재생기의 송출 함수가 보낼 트랙을 여기서 찾는다.
        self.sources: dict[TrackKey, rtc.AudioSource] = {}

    async def publish(self, keys: Set[TrackKey]) -> None:
        # 먼저 막아 두지 않으면 첫 트랙을 내보내는 순간 다른 사람도 받을 수 있다.
        self._allow_own_tracks_only()
        # 네 명의 언어가 모두 다르면 12개라 차례로 내보내면 마지막 사람의 통역이 그만큼 늦는다.
        await asyncio.gather(*(self._publish(key) for key in keys - self.sources.keys()))

    async def _publish(self, key: TrackKey) -> None:
        listener_id, speaker_id = key
        # 기본 1초 버퍼를 채우면 통역을 취소하거나 트랙을 거둘 때 지난 소리가 그만큼 남는다.
        source = rtc.AudioSource(SAMPLE_RATE_HZ, 1, queue_size_ms=60)
        publication = await self._room.local_participant.publish_track(
            rtc.LocalAudioTrack.create_audio_track(
                f"interpretation:{listener_id}:{speaker_id}", source
            )
        )
        self._track_sids[key] = publication.sid
        self.sources[key] = source
        self._allow_own_tracks_only()

    def track_sid(self, key: TrackKey) -> str | None:
        return self._track_sids.get(key)

    async def withdraw(self, keys: Set[TrackKey]) -> None:
        for key in keys & self.sources.keys():
            source = self.sources.pop(key)
            track_sid = self._track_sids.pop(key)
            await source.aclose()
            await self._room.local_participant.unpublish_track(track_sid)
            self._allow_own_tracks_only()

    async def close(self) -> None:
        for source in self.sources.values():
            await source.aclose()
        self.sources.clear()

    def _allow_own_tracks_only(self) -> None:
        """LiveKit은 기본으로 모두에게 모든 트랙을 보내므로 각자 자기 트랙만 받게 막는다."""
        allowed: dict[str, list[str]] = {}
        for (listener_id, _), track_sid in self._track_sids.items():
            allowed.setdefault(listener_id, []).append(track_sid)
        self._room.local_participant.set_track_subscription_permissions(
            allow_all_participants=False,
            participant_permissions=[
                rtc.ParticipantTrackPermission(
                    participant_identity=listener_id, allowed_track_sids=track_sids
                )
                for listener_id, track_sids in allowed.items()
            ],
        )
