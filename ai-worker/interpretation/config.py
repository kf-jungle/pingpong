"""워커가 쓰는 환경 변수를 한곳에서 읽는다."""

import os
from collections.abc import Mapping
from dataclasses import dataclass


@dataclass(frozen=True)
class Settings:
    livekit_url: str
    livekit_api_key: str
    livekit_api_secret: str
    redis_url: str
    api_base_url: str
    stage_timeout_seconds: float
    original_delay_limit_seconds: float


_REQUIRED = ("livekit_url", "livekit_api_key", "livekit_api_secret", "redis_url", "api_base_url")


def load_settings(env: Mapping[str, str] = os.environ) -> Settings:
    """빠진 값이 있으면 시작할 때 이름을 모두 알려 주고 멈춘다. 값은 로그에 남기지 않는다."""
    names = {field: field.upper() for field in _REQUIRED}
    missing = [name for name in names.values() if not env.get(name)]
    if missing:
        raise RuntimeError(f"환경 변수가 없습니다: {', '.join(missing)}")
    return Settings(
        **{field: env[name] for field, name in names.items()},
        # 임시값이다. 실제 모델의 지연을 잰 뒤 정한다.
        stage_timeout_seconds=float(env.get("STAGE_TIMEOUT_SECONDS") or 3),
        # 임시값이다. 통합 테스트에서 들어 보고 정한다.
        original_delay_limit_seconds=float(env.get("ORIGINAL_DELAY_LIMIT_SECONDS") or 2),
    )
