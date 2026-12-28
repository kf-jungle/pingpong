"""통역 워커가 없는 통화방에 워커를 다시 부른다.

LiveKit은 방을 만들 때만 워커를 배정한다. 통화 중에 워커가 꺼졌다 켜지면 그 방에는 돌아오지 않으므로
켜진 워커가 빈 방을 직접 찾는다.
"""

import asyncio
import logging
import time

from livekit import api

logger = logging.getLogger(__name__)

SCAN_SECONDS = 3
# 배정을 받은 워커가 방에 들어올 때까지 기다리는 시간
JOIN_SECONDS = 15
# 켜진 워커가 없거나 워커 서버의 CPU 사용률이 70% 이상이면 LiveKit은 배정하지 않고, 배정에 작업이
# 없는 채로 남는다. 받은 작업이 기록되기까지 최대 8초가 걸리므로 그보다 길게 기다린다.
REFUSED_SECONDS = 9


async def rejoin_rooms() -> None:
    """취소할 때까지 끝나지 않는다."""
    # shortcut: 워커 서버가 한 대라고 본다. 여러 대가 되면 같은 방을 동시에 부르지 않게 나눠야 한다.
    async with api.LiveKitAPI() as livekit:
        while True:
            try:
                rooms = (await livekit.room.list_rooms(api.ListRoomsRequest())).rooms
            except Exception:
                # 여기서 끝나면 꺼졌던 워커가 통화로 돌아올 방법이 없으므로 무엇이든 다시 시도한다.
                logger.exception("방 목록을 읽지 못했습니다")
                rooms = []
            for room in rooms:
                try:
                    await _rejoin(livekit, room.name)
                except Exception:
                    # 한 방의 오류로 다른 방까지 건너뛰지 않는다.
                    logger.exception("워커를 다시 배정하지 못했습니다: room_id=%s", room.name)
            await asyncio.sleep(SCAN_SECONDS)


async def _rejoin(livekit: api.LiveKitAPI, room_id: str) -> None:
    found = await livekit.room.list_participants(api.ListParticipantsRequest(room=room_id))
    kinds = {participant.kind for participant in found.participants}
    if api.ParticipantInfo.Kind.STANDARD not in kinds or api.ParticipantInfo.Kind.AGENT in kinds:
        return
    # 방을 만들 때 LiveKit이 한 배정도 여기에 들어 있다.
    dispatches = await livekit.agent_dispatch.list_dispatch(room_id)
    if last := max(dispatches, key=lambda item: item.state.created_at, default=None):
        waited = time.time() - last.state.created_at / 1_000_000_000
        if waited < (JOIN_SECONDS if last.state.jobs else REFUSED_SECONDS):
            return
        # 지우면 그 작업도 끝난다. 남겨 두면 늦게 들어온 워커와 둘이 되어 통역음이 두 번 들린다.
        await livekit.agent_dispatch.delete_dispatch(last.id, room_id)
    logger.info("워커가 없는 방에 다시 배정합니다: room_id=%s", room_id)
    await livekit.agent_dispatch.create_dispatch(api.CreateAgentDispatchRequest(room=room_id))
