"""호스트별 완료 파일을 봉인해 검증된 압축 파일만 순환한다."""

import base64
import gzip
import hashlib
import json
import os
import re
import shutil
import subprocess
import time
import uuid
from pathlib import Path

from .collector import REGION, ROLES
from .events import clean

MIB = 1024 * 1024
LIMIT = dict(zip(ROLES, (1024, 1024, 2048, 512, 512)))
RUN = re.compile(r"(?:routine|[0-9a-f]{32})")


def size(root):
    return sum(p.stat().st_size for p in root.glob("*/*") if p.is_file())


def pressure(root, role):
    disk = shutil.disk_usage(root)
    return max(size(root) / (LIMIT[role] * MIB), 1.0 if disk.free < disk.total / 10 else 0)


class Store:
    def __init__(self, root, role):
        self.root, self.role = Path(root), role
        self.root.mkdir(mode=0o700, parents=True, exist_ok=True)
        self.next_check = 0
        self.dropped = 0

    def append(self, run, row):
        if not RUN.fullmatch(run):
            raise ValueError("잘못된 실행 ID")
        data = clean(row)
        if not data:
            return
        data.update(service=self.role, test_run_id=run)
        folder = self.root / run
        folder.mkdir(mode=0o700, exist_ok=True)
        active = folder / "active.jsonl"
        if time.monotonic() >= self.next_check:
            self.ratio = pressure(self.root, self.role)
            self.next_check = time.monotonic() + 2
        if self.ratio >= 1 or (
            self.ratio >= 0.9
            and data["event"] not in {"error", "end", "sample_loss", "summary"}
            and not data.get("error_code")
        ):
            self.dropped += 1
            return
        if active.exists() and (
            active.stat().st_size >= 64 * MIB
            or time.time() - (folder / "opened").stat().st_mtime >= 3600
        ):
            self.seal(run)
        if not active.exists():
            (folder / "opened").touch()
        with active.open("a") as f:
            f.write(json.dumps(data, ensure_ascii=False) + "\n")

    def seal(self, run):
        active = self.root / run / "active.jsonl"
        if active.exists():
            active.rename(active.with_name(uuid.uuid4().hex + ".jsonl"))


def upload(path, bucket, role):
    if not re.fullmatch(r"[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]", bucket) or role not in ROLES:
        raise ValueError("전용 버킷과 서비스 이름을 확인하세요.")
    digest = hashlib.sha256(path.read_bytes()).digest()
    checksum = base64.b64encode(digest).decode()
    date = time.strftime("%Y-%m-%d", time.gmtime(path.stat().st_mtime))
    key = f"dev/{role}/{date}/{path.parent.name}/{digest.hex()}.jsonl.gz"
    cmd = [
        "aws",
        "--region",
        REGION,
        "--no-cli-pager",
        "--output",
        "json",
        "s3api",
        "put-object",
        "--bucket",
        bucket,
        "--key",
        key,
        "--body",
        str(path),
        "--expected-bucket-owner",
        os.environ["PP45_BUCKET_OWNER"],
        "--if-none-match",
        "*",
        "--checksum-sha256",
        checksum,
        "--server-side-encryption",
        "AES256",
    ]
    result = subprocess.run(cmd, capture_output=True, timeout=60, check=True)
    if json.loads(result.stdout).get("ChecksumSHA256") != checksum:
        raise ValueError("S3 체크섬 불일치")
    path.rename(path.with_suffix(".verified.gz"))


def sync(root, role, bucket=None, flush=False):
    """단일 백업 프로세스에서만 실행한다. 활성 파일은 건드리지 않는다."""
    for path in root.glob("*/*.jsonl"):
        if path.name == "active.jsonl" or not RUN.fullmatch(path.parent.name):
            continue
        target = path.with_suffix(".jsonl.gz")
        temp = target.with_suffix(".part")
        try:
            with (
                path.open("rb") as src,
                temp.open("wb") as dst,
                gzip.GzipFile(filename="", fileobj=dst, mode="wb", mtime=0) as zipped,
            ):
                shutil.copyfileobj(src, zipped)
            temp.replace(target)
            path.unlink()
        finally:
            temp.unlink(missing_ok=True)
    high = pressure(root, role) >= 0.7
    failed = 0
    if bucket:
        for path in sorted(root.glob("*/*.jsonl.gz")):
            if path.parent.name == "routine" and not (
                high or flush or path.name.startswith("summary-")
            ):
                continue
            try:
                upload(path, bucket, role)
            except (OSError, ValueError, KeyError, subprocess.SubprocessError):
                failed += 1
                if failed >= 3:
                    break
    if high:
        for path in sorted(root.glob("*/*.verified.gz"), key=lambda p: p.stat().st_mtime):
            if pressure(root, role) < 0.5:
                break
            path.unlink()
    return failed
