"""듣는 사람마다 통역음 트랙을 하나씩 내보낸다. 형식은 `docs/api/livekit-audio.md`에 있다.

무엇을 언제 재생할지는 재생기(`playback.py`)가 정한다.
"""

from collections.abc import Set

from livekit import rtc

from interpretation.playout import SAMPLE_RATE_HZ


class ListenerTracks:
    def __init__(self, room: rtc.Room) -> None:
        self._room = room
        self._track_sids: dict[str, str] = {}
        # 재생기의 송출 함수가 청자의 트랙을 여기서 찾는다.
        self.sources: dict[str, rtc.AudioSource] = {}

    async def publish(self, listener_ids: Set[str]) -> None:
        # 먼저 막아 두지 않으면 첫 트랙을 내보내는 순간 다른 사람도 받을 수 있다.
        self._allow_own_track_only()
        for listener_id in listener_ids - self.sources.keys():
            # 기본 1초 버퍼를 채우면 도중에 합류한 화자도 그만큼 늦게 들린다.
            source = rtc.AudioSource(SAMPLE_RATE_HZ, 1, queue_size_ms=60)
            publication = await self._room.local_participant.publish_track(
                rtc.LocalAudioTrack.create_audio_track(f"interpretation:{listener_id}", source)
            )
            self._track_sids[listener_id] = publication.sid
            self.sources[listener_id] = source
            self._allow_own_track_only()

    async def withdraw(self, listener_ids: Set[str]) -> None:
        for listener_id in listener_ids & self.sources.keys():
            source = self.sources.pop(listener_id)
            track_sid = self._track_sids.pop(listener_id)
            await source.aclose()
            await self._room.local_participant.unpublish_track(track_sid)
            self._allow_own_track_only()

    async def close(self) -> None:
        for source in self.sources.values():
            await source.aclose()
        self.sources.clear()

    def _allow_own_track_only(self) -> None:
        """LiveKit은 기본으로 모두에게 모든 트랙을 보내므로 각자 자기 트랙만 받게 막는다."""
        self._room.local_participant.set_track_subscription_permissions(
            allow_all_participants=False,
            participant_permissions=[
                rtc.ParticipantTrackPermission(
                    participant_identity=listener_id, allowed_track_sids=[track_sid]
                )
                for listener_id, track_sid in self._track_sids.items()
            ],
        )
