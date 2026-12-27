"""서버 B의 변경된 통화 설정만 교체하고 연결 확인에 실패하면 복원한다."""

import os
import re
import socket
import ssl
import struct
import subprocess
import sys
import tempfile
import time
from pathlib import Path

if __name__ == "__main__":
    sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from infra import release

BASE = Path("/opt/pingpong/infra/media")
LIVEKIT = "pingpong-livekit.service"
WATCH = "pingpong-livekit.path"
COMPOSE = ["docker", "compose", "--env-file", "/dev/null", "-f", "compose.yaml"]
IMAGE = re.compile(
    rb"(?m)^    image: (livekit/(?:caddyl4|livekit-server)@sha256:)([a-f0-9]{64})$"
)


def run(*args: str, cwd: Path = BASE, timeout: int = 60) -> bytes:
    return subprocess.check_output(args, cwd=cwd, timeout=timeout)


def files(base: Path) -> dict[str, bytes]:
    return {name: (base / name).read_bytes() for name in release.MEDIA_FILES}


def images(compose: bytes) -> dict[str, str]:
    pinned = {
        repo.decode(): (repo + sha).decode() for repo, sha in IMAGE.findall(compose)
    }
    return {
        "caddy": pinned["livekit/caddyl4@sha256:"],
        "livekit": pinned["livekit/livekit-server@sha256:"],
    }


def changes(old: dict[str, bytes], new: dict[str, bytes]) -> set[str]:
    # 서버 권한과 볼륨, 명령은 현장 설치본에 고정하고 이미지 버전만 자동으로 교체한다.
    before, after = old["compose.yaml"], new["compose.yaml"]
    if IMAGE.sub(rb"\1", before) != IMAGE.sub(rb"\1", after):
        raise ValueError("Compose 실행 방식 변경은 서버에서 별도로 검토해야 합니다.")
    previous, candidate = images(before), images(after)
    return {
        service
        for service, name in (("livekit", "livekit.yaml"), ("caddy", "caddy.json"))
        if old[name] != new[name] or previous[service] != candidate[service]
    }


def preflight(stage: Path, changed: set[str]) -> None:
    run(*COMPOSE, "config", "--quiet", cwd=stage)
    pinned = images((stage / "compose.yaml").read_bytes())
    # 검사 컨테이너에 실제 키나 인증서 디렉터리를 연결하지 않는다.
    for service in sorted(changed):
        image = pinned[service]
        run("docker", "pull", image, timeout=100)
        cmd = [
            "docker",
            "run",
            "--rm",
            "--cap-drop",
            "ALL",
            "--security-opt",
            "no-new-privileges",
        ]
        if service == "caddy":
            run(
                *cmd,
                "--network",
                "none",
                "-v",
                f"{stage}/caddy.json:/edge.json:ro",
                "--entrypoint",
                "caddy",
                image,
                "validate",
                "--config",
                "/edge.json",
            )
        else:
            # 실제 구성의 외부 IP 확인에는 STUN 통신이 필요하다. ports는 서버를 시작하지 않는다.
            run(
                *cmd,
                "--network",
                "host",
                "-v",
                f"{stage}/livekit.yaml:/livekit.yaml:ro",
                image,
                "--config",
                "/livekit.yaml",
                "ports",
            )


def check_connections() -> None:
    run("systemctl", "is-active", "--quiet", LIVEKIT, timeout=5)
    response = run(
        "curl",
        "--noproxy",
        "*",
        "-fsS",
        "--max-time",
        "3",
        "--resolve",
        "livekit.ping-pong.tech:443:127.0.0.1",
        "https://livekit.ping-pong.tech/",
        timeout=5,
    )
    if response.strip() != b"OK":
        raise RuntimeError("LiveKit HTTPS 상태 확인 실패")
    # 자격 증명 없이 TURN 할당을 요청하면 서버가 인증을 요구하는 오류 응답을 보낸다.
    tx = os.urandom(12)
    context = ssl.create_default_context()
    with (
        socket.create_connection(("127.0.0.1", 443), timeout=3) as tcp,
        context.wrap_socket(tcp, server_hostname="turn.ping-pong.tech") as tls,
    ):
        tls.sendall(struct.pack("!HHI12sHHI", 3, 8, 0x2112A442, tx, 0x19, 4, 17 << 24))
        with tls.makefile("rb") as stream:
            header = stream.read(20)
            if (
                len(header) != 20
                or header[:2] != b"\x01\x13"
                or header[4:] != b"\x21\x12\xa4\x42" + tx
            ):
                raise RuntimeError("TURN/TLS 응답이 요청과 일치하지 않습니다.")
            size = int.from_bytes(header[2:4], "big")
            attrs = stream.read(size)
        # TURN 오류 중 401만 정상이다. 각 속성은 4바이트 경계까지 채워진다.
        while len(attrs) >= 4:
            kind, length = struct.unpack_from("!HH", attrs)
            if length > len(attrs) - 4:
                break
            if kind == 9 and length >= 4 and attrs[6:8] == b"\x04\x01":
                return
            attrs = attrs[4 + ((length + 3) // 4 * 4) :]
        raise RuntimeError("TURN/TLS 인증 요청을 확인할 수 없습니다.")


def restart(changed: set[str]) -> None:
    if "livekit" in changed:
        run("systemctl", "reset-failed", WATCH, LIVEKIT)
        run("systemctl", "restart", LIVEKIT)
        run("systemctl", "start", WATCH)
    if "caddy" in changed:
        run(
            *COMPOSE,
            "up",
            "-d",
            "--force-recreate",
            "--no-deps",
            "--no-build",
            "--pull",
            "never",
            "caddy",
        )
    deadline = time.monotonic() + 50
    while True:
        try:
            check_connections()
            return
        except (OSError, RuntimeError, subprocess.SubprocessError):
            if time.monotonic() >= deadline:
                raise
            time.sleep(2)


def install(stage: Path, updated: dict[str, bytes]) -> None:
    # Docker의 기존 읽기 전용 마운트에 쓰지 않고, 완성된 파일을 같은 파일시스템에서 바꾼다.
    for name, data in updated.items():
        pending = stage / name
        pending.write_bytes(data)
        pending.chmod(0o600)
        pending.replace(BASE / name)


def deploy(expected: str) -> None:
    if not re.fullmatch("[0-9a-f]{64}", expected):
        raise ValueError("잘못된 배포 버전입니다.")
    with tempfile.TemporaryDirectory(dir=BASE) as temp:
        stage = Path(temp)
        release.download("media", expected, stage)
        old, new = files(BASE), files(stage)
        changed = changes(old, new)
        if not changed:
            # 직전 실행이 파일 교체 도중 끊겼을 수 있어 버전 기록 전에 연결을 확인한다.
            check_connections()
            print("동일한 설정이므로 재시작하지 않습니다.")
            return
        preflight(stage, changed)
        check_connections()
        updated = {name: data for name, data in new.items() if old[name] != data}
        try:
            install(stage, updated)
            restart(changed)
        except (OSError, RuntimeError, subprocess.SubprocessError):
            install(stage, {name: old[name] for name in updated})
            restart(changed)
            print("이전 통화 설정 복구 완료", file=sys.stderr)
            raise
        print("배포 및 연결 확인 완료", *sorted(changed))


if __name__ == "__main__":
    os.umask(0o077)
    deploy(sys.argv[1])
