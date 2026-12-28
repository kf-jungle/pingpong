"""워커가 쓰는 환경 변수를 한곳에서 읽는다."""

import os
from collections.abc import Mapping
from dataclasses import dataclass
from urllib.parse import urlparse


def voice_clone_token(env: Mapping[str, str] = os.environ) -> str:
    """설정하지 않은 환경은 기존 기본음 경로만 쓴다."""
    return env.get("VOICE_CLONE_WORKER_TOKEN", "")


@dataclass(frozen=True)
class SttConfig:
    """기본값이면 모델 서버 없이 가짜 응답을 쓴다."""

    provider: str = "fake"
    url: str = ""
    model: str = "Qwen/Qwen3-ASR-0.6B"
    timeout_ms: int = 1000
    # 실제 목소리에서 오히려 더 틀린 적이 있어, GPU 서버에서 다시 재기 전까지 끈다.
    send_terms: bool = False


@dataclass(frozen=True)
class TranslationConfig:
    """기본값이면 모델 서버 없이 가짜 응답을 쓴다. 제한 시간은 재시도까지 합친 시간이다."""

    provider: str = "fake"
    url: str = ""
    model: str = "google/gemma-4-E4B-it"
    timeout_ms: int = 1000


@dataclass(frozen=True)
class Settings:
    livekit_url: str
    livekit_api_key: str
    livekit_api_secret: str
    redis_url: str
    api_base_url: str
    interpretation_limit_seconds: float
    original_delay_limit_seconds: float
    stt: SttConfig = SttConfig()
    translation: TranslationConfig = TranslationConfig()
    tts_start_buffer_ms: int = 200


_REQUIRED = ("livekit_url", "livekit_api_key", "livekit_api_secret", "redis_url", "api_base_url")
_PROVIDERS = ("fake", "vllm")


def load_settings(env: Mapping[str, str] = os.environ) -> Settings:
    """빠진 값이 있으면 시작할 때 이름을 모두 알려 주고 멈춘다. 값은 로그에 남기지 않는다."""
    names = {field: field.upper() for field in _REQUIRED}
    missing = [name for name in names.values() if not env.get(name)]
    for stage in ("STT", "TRANSLATION"):
        if env.get(f"{stage}_PROVIDER") == "vllm" and not env.get(f"{stage}_URL"):
            missing.append(f"{stage}_URL")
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
        # 임시값이다. 실제 모델의 지연을 잰 뒤 정한다. 말이 끝난 때부터 말끝 판단, 인식, 번역,
        # 합성을 모두 합쳐 이 시간을 넘기면 통역을 포기하고 원음을 들려준다.
        interpretation_limit_seconds=float(env.get("INTERPRETATION_LIMIT_SECONDS") or 3),
        # 임시값이다. 대신 들려줄 원음이 앞 음성을 기다리다 말이 끝난 때부터 이만큼 늦으면 버린다.
        original_delay_limit_seconds=float(env.get("ORIGINAL_DELAY_LIMIT_SECONDS") or 10),
        stt=SttConfig(
            **_load_model(env, "STT", SttConfig),
            send_terms=_bool(env, "STT_SEND_TERMS", SttConfig.send_terms),
        ),
        translation=TranslationConfig(**_load_model(env, "TRANSLATION", TranslationConfig)),
        # 임시값이다. 통역 목소리가 이만큼 만들어지면 나머지를 기다리지 않고 재생한다. L4에서 잰
        # 조각 도착 시각으로는 40~200ms의 시작 시각이 같고 200ms가 가장 덜 끊겼다. 실제 서버에서
        # 다시 재고 정한다. 30초인 최대 문장보다 길게(예: 60000) 잡으면 모두 만든 뒤 재생한다.
        tts_start_buffer_ms=_positive_int(env, "TTS_START_BUFFER_MS", Settings.tts_start_buffer_ms),
    )
    # 원음 한도가 더 짧으면 시간을 다 쓰고 실패한 말은 원음으로도 들리지 않는다.
    if not 0 < settings.interpretation_limit_seconds < settings.original_delay_limit_seconds:
        raise RuntimeError(
            "INTERPRETATION_LIMIT_SECONDS는 0보다 크고"
            " ORIGINAL_DELAY_LIMIT_SECONDS보다 작아야 합니다"
        )
    return settings


def _load_model(
    env: Mapping[str, str], stage: str, default: type[SttConfig] | type[TranslationConfig]
) -> dict[str, str | int]:
    """STT와 번역이 똑같이 쓰는 값 네 개를 읽는다."""
    provider = env.get(f"{stage}_PROVIDER") or default.provider
    if provider not in _PROVIDERS:
        raise RuntimeError(f"{stage}_PROVIDER는 {', '.join(_PROVIDERS)} 중 하나여야 합니다.")
    return {
        "provider": provider,
        "url": env.get(f"{stage}_URL") or default.url,
        "model": env.get(f"{stage}_MODEL") or default.model,
        "timeout_ms": _positive_int(env, f"{stage}_TIMEOUT_MS", default.timeout_ms),
    }


def _bool(env: Mapping[str, str], name: str, default: bool) -> bool:
    raw = env.get(name)
    if not raw:
        return default
    if raw not in ("true", "false"):
        raise RuntimeError(f"{name}는 true 또는 false여야 합니다.")
    return raw == "true"


def _positive_int(env: Mapping[str, str], name: str, default: int) -> int:
    raw = env.get(name)
    if not raw:
        return default
    if not raw.isdecimal() or int(raw) == 0:
        raise RuntimeError(f"{name}는 1 이상의 정수여야 합니다.")
    return int(raw)


@dataclass(frozen=True)
class SpeechEndpoints:
    clone: str
    default: str


def speech_endpoints(env: Mapping[str, str] = os.environ) -> SpeechEndpoints:
    return SpeechEndpoints(env.get("VOICE_CLONE_URL", ""), env.get("VOICE_DEFAULT_URL", ""))
