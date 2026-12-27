"""워커가 쓰는 환경 변수를 한곳에서 읽는다."""

import os
from collections.abc import Mapping
from dataclasses import dataclass


def voice_clone_token(env: Mapping[str, str] = os.environ) -> str:
    """설정하지 않은 환경은 기존 기본음 경로만 쓴다."""
    return env.get("VOICE_CLONE_WORKER_TOKEN", "")


@dataclass(frozen=True)
class Settings:
    livekit_url: str
    livekit_api_key: str
    livekit_api_secret: str
    redis_url: str
    api_base_url: str


def load_settings(env: Mapping[str, str] = os.environ) -> Settings:
    """빠진 값이 있으면 시작할 때 이름을 모두 알려 주고 멈춘다. 값은 로그에 남기지 않는다."""
    names = {field: field.upper() for field in Settings.__dataclass_fields__}
    missing = [name for name in names.values() if not env.get(name)]
    if missing:
        raise RuntimeError(f"환경 변수가 없습니다: {', '.join(missing)}")
    return Settings(**{field: env[name] for field, name in names.items()})


@dataclass(frozen=True)
class SpeechEndpoints:
    clone: str
    default: str


def speech_endpoints(env: Mapping[str, str] = os.environ) -> SpeechEndpoints:
    return SpeechEndpoints(env.get("VOICE_CLONE_URL", ""), env.get("VOICE_DEFAULT_URL", ""))
