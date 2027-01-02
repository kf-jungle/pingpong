"""입장 API(PP-14)가 나오기 전까지 로컬 통화 시험에 쓸 방과 참여자를 만든다.

원래 Redis에는 API 서버만 쓴다. 이 스크립트는 그 자리를 로컬에서만 대신한다.
"""

import argparse
import json
import os
import uuid
from datetime import timedelta
from urllib.parse import quote, urlparse

from livekit import api
from redis import Redis

LOCAL_HOSTS = {"localhost", "127.0.0.1"}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("langs", nargs="*", default=["ko", "en"], help="참여자마다 쓰는 언어")
    parser.add_argument("--web", default="http://localhost:5173")
    args = parser.parse_args()

    redis_url = os.environ["REDIS_URL"]
    for url in (redis_url, os.environ["LIVEKIT_URL"]):
        if urlparse(url).hostname not in LOCAL_HOSTS:
            parser.error("로컬 Redis와 LiveKit에서만 쓸 수 있습니다")

    room_id = f"r_{uuid.uuid4().hex[:8]}"
    participants = [
        {
            "participant_id": f"p_{uuid.uuid4().hex[:8]}",
            "number": number,
            "nickname": f"{lang}-{number}",
            "speak_lang": lang,
            "listen_lang": lang,
            "interpretation_on": True,
            "voice_clone_on": False,
            "voice_sample_id": None,
            "default_voice_id": "default_01",
            "transcript_consent": False,
        }
        for number, lang in enumerate(args.langs, start=1)
    ]
    state = {
        "room_id": room_id,
        "version": 1,
        "game": "pubg",
        "map": None,
        "glossary_version": 1,
        "participants": participants,
    }
    glossary = {
        "glossary_version": 1,
        "terms": [
            {
                "term_id": "t_1",
                "layer": "GAME",
                "source_text": "확킬",
                "source_lang": "ko",
                "translations": {"en": "confirm the kill"},
            }
        ],
    }
    with Redis.from_url(redis_url) as redis:
        # 방 상태가 가리키는 용어집이 먼저 있어야 한다.
        redis.set(f"room:{room_id}:glossary:v1", json.dumps(glossary), ex=timedelta(days=1))
        redis.set(f"room:{room_id}:state", json.dumps(state), ex=timedelta(days=1))

    print(f"방: {room_id}")
    for participant in participants:
        entry = {
            "room_id": room_id,
            "participant_id": participant["participant_id"],
            "room_token": "dev",
            "livekit_token": livekit_token(room_id, participant["participant_id"]),
        }
        data = quote(json.dumps({"entry": entry, "participants": participants}))
        # '#' 뒤는 서버로 보내지 않으므로 토큰이 접속 로그에 남지 않는다.
        print(f"{participant['nickname']}: {args.web}/dev/call#{data}")


def livekit_token(room_id: str, participant_id: str) -> str:
    """API 서버의 `RoomTokenService`와 같은 권한만 준다."""
    return (
        api.AccessToken()
        .with_identity(participant_id)
        .with_ttl(timedelta(minutes=10))
        .with_grants(
            api.VideoGrants(
                room_join=True,
                room=room_id,
                can_publish_sources=["microphone", "screen_share", "screen_share_audio"],
                can_publish_data=True,
            )
        )
        .to_jwt()
    )


if __name__ == "__main__":
    main()
