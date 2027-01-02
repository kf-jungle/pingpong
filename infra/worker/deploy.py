"""CI에서 고른 워커와 공개 main의 내용이 일치할 때만 서버 C를 교체한다."""

import http.client
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from typing import NoReturn

# 서버에서는 -I로 사용자 검색 경로를 끄고 관리자가 설치한 코드만 불러온다.
if __name__ == "__main__":
    sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from infra import release

ROOT = Path("/opt/pingpong")
CURRENT = ROOT / "worker-current"
RELEASES = ROOT / "worker-releases"
WORKER = "pingpong-worker.service"
CONFIG = "pingpong-worker-config.service"
ENTRY = Path("interpretation/worker.py")
LOADER = Path(release.WORKER_LOADER)


def prepare(dest: Path) -> None:
    # 기존 워커에는 손대지 않고 새 가상 환경에서 설치와 모듈 검사를 마친다.
    venv = dest / ".venv"
    venv.mkdir()
    shutil.chown(venv, user="ppworker")
    subprocess.run(
        [
            "/usr/sbin/runuser",
            "-u",
            "ppworker",
            "--",
            "/usr/local/bin/uv",
            "sync",
            "--python",
            "/usr/bin/python3.12",
            "--locked",
            "--no-dev",
            "--no-build",
            "--no-install-project",
            "--no-python-downloads",
            "--no-config",
            "--no-cache",
        ],
        cwd=dest,
        check=True,
        timeout=210,
    )
    subprocess.run(["chown", "-Rh", "root:root", venv], check=True)
    subprocess.run(
        [
            "/usr/sbin/runuser",
            "-u",
            "ppworker",
            "--",
            venv / "bin/python",
            "-s",
            "-B",
            "-c",
            "import interpretation.worker",
        ],
        cwd=dest,
        check=True,
        timeout=30,
    )


def check_settings(candidate: Path) -> None:
    # 실제 서비스 계정으로 후보 로더의 필수값·유형과 복호화 후 워커 설정을 검사한다.
    # SSM 로그에 설정값이나 외부 프로그램의 오류 본문이 노출되지 않게 한다.
    command = [
        "/usr/sbin/runuser",
        "-u",
        "ppworker",
        "--",
        "/usr/bin/python3.12",
        "-I",
        "-B",
        candidate / LOADER,
        "worker",
    ]
    options = {
        "cwd": candidate,
        "env": {"PATH": "/usr/local/bin:/usr/bin:/bin"},
        "stderr": subprocess.DEVNULL,
        "timeout": 60,
    }
    subprocess.run(command, check=True, stdout=subprocess.DEVNULL, **options)
    # 로더가 잘못된 채로 0을 반환해도 자식 프로세스가 끝까지 실행돼야 성공이다.
    result = subprocess.run(
        [
            *command,
            "--",
            candidate / ".venv/bin/python",
            "-s",
            "-B",
            "-c",
            "from interpretation.config import load_settings; load_settings(); print('OK')",
        ],
        check=True,
        stdout=subprocess.PIPE,
        **options,
    )
    if result.stdout.strip() != b"OK":
        raise RuntimeError("워커 설정 검사가 완료되지 않았습니다.")


def systemctl(*args: str) -> None:
    subprocess.run(["systemctl", *args], check=True, timeout=75)


def healthy() -> bool:
    # LiveKit Agents의 start 모드는 서버 등록 전까지 503을 반환한다.
    connection = http.client.HTTPConnection("127.0.0.1", 8081, timeout=2)
    try:
        systemctl("is-active", "--quiet", WORKER)
        connection.request("GET", "/")
        response = connection.getresponse()
        return response.status == 200 and response.read(3) == b"OK"
    except (OSError, http.client.HTTPException, subprocess.CalledProcessError):
        return False
    finally:
        connection.close()


def in_call() -> bool:
    connection = http.client.HTTPConnection("127.0.0.1", 8081, timeout=2)
    try:
        connection.request("GET", "/worker")
        # LiveKit Agents는 값이 0인 항목을 응답에서 뺀다.
        return bool(json.load(connection.getresponse()).get("active_jobs"))
    except (OSError, http.client.HTTPException, ValueError):
        # 꺼졌거나 응답하지 않는 워커는 교체해서 고친다.
        return False
    finally:
        connection.close()


def defer() -> NoReturn:
    print("통화 중이라 워커를 교체하지 않았습니다.", file=sys.stderr)
    # 배포를 요청한 쪽은 출력을 읽지 않으므로 종료 코드로 구분한다.
    sys.exit(os.EX_TEMPFAIL)


def start() -> None:
    for unit in (CONFIG, WORKER):
        try:
            systemctl("is-failed", "--quiet", unit)
        except subprocess.CalledProcessError as exc:
            if exc.returncode == 1:
                continue
            raise
        systemctl("reset-failed", unit)
    systemctl("restart", CONFIG)
    systemctl("start", WORKER)
    for _ in range(30):
        if healthy():
            return
        time.sleep(2)
    raise RuntimeError("워커 등록을 확인할 수 없습니다.")


def point_to(target: Path) -> None:
    pending = CURRENT.with_suffix(".next")
    pending.unlink(missing_ok=True)
    pending.symlink_to(target)
    pending.replace(CURRENT)


def activate(candidate: Path, previous: Path) -> None:
    systemctl("stop", WORKER)
    try:
        point_to(candidate)
        start()
    except (OSError, RuntimeError, subprocess.SubprocessError):
        # 중지 명령이 실패해도 다음 기동은 직전 워커와 로더를 함께 사용해야 한다.
        try:
            systemctl("stop", WORKER)
        finally:
            point_to(previous)
        if (previous / ENTRY).is_file():
            start()
            print("직전 워커 복구 완료", file=sys.stderr)
        else:
            systemctl("restart", CONFIG)
            print("첫 배포 실패로 워커 실행 전 상태 복구", file=sys.stderr)
        # 복구 중 중지가 실패한 프로세스가 여전히 새 파일을 사용할 수 있다.
        # 직전 버전 복구까지 성공한 경우에만 실패한 후보를 지운다.
        shutil.rmtree(candidate)
        raise


def deploy(expected: str, *, during_call: bool = False) -> None:
    if not re.fullmatch("[0-9a-f]{64}", expected):
        raise ValueError("워커 버전 형식 오류")
    if not CURRENT.is_symlink():
        raise RuntimeError("서버 C 최초 설치가 필요합니다.")
    previous = CURRENT.resolve(strict=True)
    if previous != ROOT / "ai-worker" and previous.parent != RELEASES:
        raise RuntimeError("알 수 없는 워커 경로입니다.")
    loader = ROOT / LOADER
    if (
        not loader.is_symlink()
        or loader.readlink() != CURRENT / LOADER
        or not loader.is_file()
    ):
        raise RuntimeError("서버 C의 워커 설정 로더 연결을 확인하세요.")
    if previous.name.startswith(f"worker-{expected}-") and healthy():
        print("동일한 워커가 이미 실행 중입니다.")
        return
    # 통화 중인 서버에서 설치하면 통역이 느려질 수 있어 내려받기 전에도 확인한다.
    if not during_call and in_call():
        defer()
    RELEASES.mkdir(exist_ok=True)
    candidate = Path(tempfile.mkdtemp(prefix=f"worker-{expected}-", dir=RELEASES))
    try:
        candidate.chmod(0o755)
        release.download("worker", expected, candidate)
        if not (candidate / ENTRY).is_file():
            raise RuntimeError("워커 실행 파일이 없습니다.")
        if not (candidate / LOADER).is_file():
            raise RuntimeError("워커 설정 로더가 없습니다.")
        prepare(candidate)
        check_settings(candidate)
    except (OSError, RuntimeError, ValueError, subprocess.SubprocessError):
        shutil.rmtree(candidate)
        raise
    # 설치하는 동안 통화가 시작됐을 수 있다. 통화가 끝나기를 기다리지 않는다. SSM 제한 시간
    # 720초를 설치와 복구가 모두 쓸 수 있다.
    if not during_call and in_call():
        shutil.rmtree(candidate)
        defer()
    activate(candidate, previous)
    # 새 버전과 이전 버전만 유지한다. 최초 설치본은 별도 경로에 둔다.
    for old in RELEASES.glob("worker-*"):
        if (
            re.fullmatch(r"worker-[0-9a-f]{64}-[a-z0-9_]{8}", old.name)
            and old not in (candidate, previous)
            and old.is_dir()
            and not old.is_symlink()
        ):
            shutil.rmtree(old)
    print(f"워커 등록 완료 {expected}")


if __name__ == "__main__":
    if len(sys.argv) == 2:
        # 소스와 가상 환경은 ppworker가 읽을 수 있어야 한다. 인증 정보는 저장하지 않는다.
        os.umask(0o022)
        # 인자로 받으면 SSM 문서와 이 파일을 서로 다른 때 갱신했을 때 배포가 모두 실패한다.
        deploy(
            sys.argv[1],
            during_call=os.environ.get("SSM_WorkerDuringCall") == "true",
        )
    else:
        sys.exit("워커 버전을 지정하세요.")
