"""서버 B가 부팅할 때 기존 LiveKit 키를 전용 메모리 디렉터리에 준비한다."""

import json
import os
import stat
import subprocess
import sys
import tempfile
from pathlib import Path

PREFIX = "/pingpong/dev/livekit/LIVEKIT_API_"
NAMES = (PREFIX + "KEY", PREFIX + "SECRET")
ARN_PREFIX = "arn:aws:ssm:ap-northeast-2:<AWS_ACCOUNT_ID>:parameter"
TARGET = Path("livekit.keys")


def read_pair() -> dict[str, str]:
    if "<" in ARN_PREFIX:
        raise ValueError("설치 시 팀 계정 번호를 지정해야 합니다.")
    # 개인 프로필이나 임의의 엔드포인트 대신 인스턴스 역할만 사용한다.
    proc = subprocess.run(
        [
            "/usr/bin/aws",
            "--no-cli-pager",
            "--region",
            "ap-northeast-2",
            "--output",
            "json",
            "ssm",
            "get-parameters",
            "--with-decryption",
            "--names",
            *NAMES,
        ],
        env={
            "PATH": "/usr/bin:/bin",
            "HOME": "/nonexistent",
            "AWS_SHARED_CREDENTIALS_FILE": "/dev/null",
            "AWS_CONFIG_FILE": "/dev/null",
        },
        stdin=subprocess.DEVNULL,
        stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL,
        timeout=40,
        check=True,
    )
    result = json.loads(proc.stdout)
    rows = result["Parameters"]
    if result.get("InvalidParameters") or len(rows) != 2:
        raise ValueError()
    values = {}
    for row in rows:
        name, value = row["Name"], row["Value"]
        if (
            name not in NAMES
            or name in values
            or row["Type"] != "SecureString"
            or row["ARN"] != ARN_PREFIX + name
            or not isinstance(value, str)
            or not value.strip()
            or not value.isprintable()
        ):
            raise ValueError()
        values[name] = value
    key, secret = (values[n] for n in NAMES)
    if key.lower() == "devkey" or len(secret) < 32:
        raise ValueError()
    return {key: secret}


def publish(pair: dict[str, str]) -> None:
    # 실행 중인 컨테이너가 이전 파일을 계속 참조할 수 있어 덮어쓰지 않는다.
    if os.path.lexists(TARGET):
        s = TARGET.lstat()
        if (
            not stat.S_ISREG(s.st_mode)
            or s.st_uid != 0
            or stat.S_IMODE(s.st_mode) != 0o600
        ):
            raise PermissionError()
        if json.loads(TARGET.read_bytes()) != pair:
            raise ValueError()
        return
    fd, tmp = tempfile.mkstemp(prefix=".livekit-", dir=TARGET.parent)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as fp:
            json.dump(pair, fp)
            fp.flush()
            os.fsync(fp.fileno())
        # 쓰기 중인 파일을 systemd가 발견해 LiveKit을 먼저 실행하지 않도록 한다.
        os.link(tmp, TARGET)
    finally:
        os.unlink(tmp)


def main() -> None:
    os.umask(0o077)
    directory = Path.cwd()
    info = directory.stat()
    if (
        directory != Path("/run/pingpong-livekit")
        or info.st_uid != 0
        or stat.S_IMODE(info.st_mode) != 0o700
    ):
        raise PermissionError()
    fs = subprocess.check_output(
        ["/usr/bin/findmnt", "-n", "-o", "FSTYPE", "-T", "."],
        stderr=subprocess.DEVNULL,
        timeout=5,
    )
    if fs.strip() != b"tmpfs":
        raise PermissionError()
    publish(read_pair())


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, KeyError, TypeError, subprocess.SubprocessError):
        # 실패할 때도 AWS 응답이나 키가 로그에 남지 않게 한다.
        sys.exit(
            "LiveKit key loading failed. Check runtime permissions and SSM access."
        )
