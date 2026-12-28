"""GPU 없이 통화를 시험할 때 기본 목소리 합성 서버(`VOICE_DEFAULT_URL`)를 대신한다.

글을 읽지 않고 언어마다 높이가 다른 신호음을 돌려준다. 통화 중에 브라우저로 아래 주소를 열면
합성 실패를 흉내 낸다.

    http://localhost:8002/mode/fail    바로 실패한다
    http://localhost:8002/mode/cut     절반만 보내고 끊는다
    http://localhost:8002/mode/slow    제한 시간을 넘길 만큼 늦게 답한다
    http://localhost:8002/mode/ok      정상으로 돌아온다
"""

import argparse
import asyncio
import math
from array import array

from aiohttp import web

SAMPLE_RATE_HZ = 24_000
TONE_HZ = {"Korean": 440, "English": 660, "Japanese": 880, "Chinese": 1100}
TONE_SECONDS = 0.8
SLOW_SECONDS = 5
# 측정한 L4 서버처럼 소리 160ms를 60ms마다 보낸다.
CHUNK_BYTES = SAMPLE_RATE_HZ * 2 * 160 // 1000
CHUNK_SECONDS = 0.06
MODES = ("ok", "fail", "cut", "slow")
MODE = web.AppKey("mode", dict[str, str])


async def speech(request: web.Request) -> web.StreamResponse:
    mode = request.app[MODE]["name"]
    if mode == "fail":
        raise web.HTTPServiceUnavailable
    if mode == "slow":
        await asyncio.sleep(SLOW_SECONDS)
    body = await request.json()
    pcm = _tone(TONE_HZ[body["language"]])
    response = web.StreamResponse(headers={"Content-Type": "audio/pcm"})
    await response.prepare(request)
    for start in range(0, len(pcm) // 2 if mode == "cut" else len(pcm), CHUNK_BYTES):
        await response.write(pcm[start : start + CHUNK_BYTES])
        await asyncio.sleep(CHUNK_SECONDS)
    if mode == "cut":
        request.transport.close()
    return response


async def set_mode(request: web.Request) -> web.Response:
    name = request.match_info["name"]
    if name not in MODES:
        raise web.HTTPNotFound
    request.app[MODE]["name"] = name
    return web.Response(text=f"mode: {name}\n")


def _tone(hz: int) -> bytes:
    step = 2 * math.pi * hz / SAMPLE_RATE_HZ
    count = int(SAMPLE_RATE_HZ * TONE_SECONDS)
    return array("h", (int(6000 * math.sin(step * i)) for i in range(count))).tobytes()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--port", type=int, default=8002)
    args = parser.parse_args()
    app = web.Application()
    app[MODE] = {"name": "ok"}
    app.add_routes([web.post("/v1/audio/speech", speech), web.get("/mode/{name}", set_mode)])
    web.run_app(app, host="127.0.0.1", port=args.port)


if __name__ == "__main__":
    main()
