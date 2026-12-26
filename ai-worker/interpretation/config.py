"""워커가 쓰는 환경 변수를 한곳에서 읽는다."""

import os
from collections.abc import Mapping
from dataclasses import dataclass
from urllib.parse import urlparse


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
    try:
        url = urlparse(env["REDIS_URL"])
        _ = url.port
        # 비밀번호에 / ? # 이 그대로 있으면 주소가 거기서 잘리고 뒤쪽에 @가 남는다.
        if "@" in url.path + url.query + url.fragment:
            raise ValueError
    except ValueError:
        # 그대로 연결하면 비밀번호 일부가 들어 있는 오류 문구가 로그에 남는다.
        raise RuntimeError(
            "REDIS_URL 형식이 잘못됐습니다. 비밀번호의 특수문자는 퍼센트 인코딩하세요"
        ) from None
    settings = Settings(
        **{field: env[name] for field, name in names.items()},
        # 임시값이다. 실제 모델의 지연을 잰 뒤 정한다.
        stage_timeout_seconds=float(env.get("STAGE_TIMEOUT_SECONDS") or 3),
        # 임시값이다. 통합 테스트에서 들어 보고 정한다.
        original_delay_limit_seconds=float(env.get("ORIGINAL_DELAY_LIMIT_SECONDS") or 2),
    )
    if not (settings.stage_timeout_seconds > 0 and settings.original_delay_limit_seconds >= 0):
        raise RuntimeError(
            "STAGE_TIMEOUT_SECONDS는 0보다 크고 ORIGINAL_DELAY_LIMIT_SECONDS는 0 이상이어야 합니다"
        )
    return settings
