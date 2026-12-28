"""워커가 켜질 때 Redis와 API 서버에 닿는지 확인해 로그로 남긴다. LiveKit은 등록 로그로 안다."""

import asyncio
import logging
from collections.abc import Awaitable

import aiohttp
from redis.asyncio import Redis
from redis.exceptions import RedisError

from interpretation.config import Settings

logger = logging.getLogger(__name__)

TIMEOUT_SECONDS = 5


async def check_connections(settings: Settings) -> None:
    await asyncio.gather(
        _check("Redis", _ping_redis(settings.redis_url)),
        _check("API 서버", _get_health(settings.api_base_url)),
    )


async def _check(name: str, work: Awaitable[None]) -> None:
    try:
        async with asyncio.timeout(TIMEOUT_SECONDS):
            await work
    except (RedisError, aiohttp.ClientError, OSError) as error:
        # 예외 문구에는 주소가 들어 있어 종류만 남긴다.
        logger.error("%s에 연결하지 못했습니다: %s", name, type(error).__name__)
    else:
        logger.info("%s에 연결됐습니다", name)


async def _ping_redis(url: str) -> None:
    async with Redis.from_url(url) as redis:
        await redis.ping()


async def _get_health(base_url: str) -> None:
    async with (
        aiohttp.ClientSession(raise_for_status=True) as session,
        session.get(f"{base_url}/actuator/health"),
    ):
        pass
