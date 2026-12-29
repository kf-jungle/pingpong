"""호스트별 수집기. 시험은 별도 사용자로 실행하고 원격에는 고정 명령만 노출한다."""

import argparse
import json
import os
import platform
import queue
import shutil
import signal
import socket
import socketserver
import subprocess
import threading
import time
import uuid
from collections import deque
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from .archive import RUN, Store, pressure, sync
from .collector import ADDRESS, EVENT, ROLES, memory_metric
from .diagnose import summarize
from .events import clean, parse, utc

ROOT = Path("/var/lib/pingpong/diagnostics")


class Sampler:
    def __init__(self):
        self.previous = None

    def read(self, root, role):
        data = dict(event="host", disk_free_mib=shutil.disk_usage(root).free // 2**20)
        if platform.system() == "Linux":
            data["ram_pct"] = round(
                memory_metric(role, Path("/proc/meminfo").read_text())["Value"], 2
            )
            cpu = list(map(int, Path("/proc/stat").read_text().splitlines()[0].split()[1:9]))
            now = (sum(cpu), cpu[3] + cpu[4])
            if self.previous and now[0] > self.previous[0]:
                data["cpu_pct"] = round(
                    100 * (1 - (now[1] - self.previous[1]) / (now[0] - self.previous[0])), 2
                )
            self.previous = now
            net = [
                line.split(":")[1].split()
                for line in Path("/proc/net/dev").read_text().splitlines()[2:]
                if not line.strip().startswith("lo:")
            ]
            data.update(rx_bytes=sum(int(x[0]) for x in net), tx_bytes=sum(int(x[8]) for x in net))
        if role.startswith("gpu-"):
            result = subprocess.run(
                [
                    "nvidia-smi",
                    "--query-gpu=utilization.gpu,memory.used,memory.total",
                    "--format=csv,noheader,nounits",
                ],
                capture_output=True,
                text=True,
                timeout=2,
                check=True,
            )
            gpu, used, total = map(int, result.stdout.splitlines()[0].split(","))
            data.update(gpu_pct=gpu, vram_used_mib=used, vram_total_mib=total)
        return data


class Node:
    def __init__(self, root, role, local=False):
        self.role = role
        self.local = local
        self.store = Store(root, role)
        self.root = self.store.root
        self.bucket = None if local else os.getenv("PP45_BUCKET")
        self.active = None
        self.last = None
        self.until = 0
        self.stop_at = 0
        self.sample = Sampler()
        self.window = deque(maxlen=4096)
        self.inbox = queue.Queue(maxsize=8192)
        self.next_sample = 0
        self.next_sync = 0
        self.last_sample = None
        self.backup = "local" if not self.bucket else "pending"
        self.pool = ThreadPoolExecutor(max_workers=1)
        self.job = None
        self.failures = 0
        self.feed_ok = local
        self.running = True
        self.last_loss = 0
        self.hourly = dict(count=0, http_5xx=0, http_429=0)
        self.next_summary = time.monotonic() + 3600
        self.release = os.getenv("PP45_RELEASE_SHA", "")
        for path in self.root.glob("*/active.jsonl"):
            if RUN.fullmatch(path.parent.name) and path.parent.name != "routine":
                self.store.append(path.parent.name, dict(event="end", outcome="interrupted"))
                self.store.seal(path.parent.name)

    def offer(self, row):
        try:
            self.inbox.put_nowait((time.monotonic(), row))
        except queue.Full:
            self.store.dropped += 1

    def write(self, row):
        try:
            row = clean(dict(row, release_sha=self.release))
            if not row:
                return
            row["service"] = self.role
            self.hourly["count"] += 1
            if row["event"] == "proxy":
                status = row.get("status", 0)
                self.hourly["http_5xx"] += int(status >= 500)
                self.hourly["http_429"] += int(status == 429)
                if not self.active and status != 429 and status < 500:
                    return
            self.store.append(self.active or "routine", row)
            self.window.append(row)
        except OSError:
            self.store.dropped += 1

    def expire(self):
        if self.active and time.monotonic() >= self.until:
            self.finish("success")

    def finish(self, outcome):
        if not self.active:
            return
        self.write(dict(event="end", outcome=outcome, dropped=self.store.dropped))
        self.last = self.active
        self.active = None
        self.stop_at = 0
        self.next_sync = 0
        self.next_sample = 0
        self.store.seal(self.last)
        if self.bucket:
            self.backup = "pending"

    def ready(self):
        if self.local:
            return True
        if not self.last_sample or time.monotonic() - self.last_sample > 75:
            return False
        if self.role.startswith("gpu-"):
            # GPU 노드의 실제 모델 준비 검사가 갱신하는 신호만 사용한다.
            flag = Path("/run/pingpong-model/ready")
            return flag.is_file() and 0 <= time.time() - flag.stat().st_mtime < 30
        unit = {
            "worker": "pingpong-worker",
            "livekit": "pingpong-livekit",
            "backend": "pingpong-api-feed",
        }[self.role]
        try:
            return (
                self.feed_ok
                and subprocess.run(
                    ["systemctl", "is-active", "--quiet", unit], timeout=2, capture_output=True
                ).returncode
                == 0
            )
        except (OSError, subprocess.SubprocessError):
            return False

    def command(self, action, run="routine", minutes=30):
        self.expire()
        if action not in ("status", "start", "stop") or not RUN.fullmatch(run):
            raise ValueError("잘못된 요청")
        if action != "status" and run == "routine":
            raise ValueError("시험 ID 필요")
        ratio = pressure(self.root, self.role)
        if action == "start" and self.active != run:
            if self.active or (self.root / run).exists() or not 1 <= minutes <= 60:
                raise ValueError("중복 또는 만료된 실행")
            if ratio >= 0.9 or not self.ready():
                raise ValueError("준비 확인 필요")
            self.window.clear()
            self.active = run
            self.until = time.monotonic() + minutes * 60
            self.stop_at = int(time.time()) + minutes * 60
            self.next_sample = 0
            self.write(dict(event="start"))
            if not (self.root / run / "active.jsonl").exists():
                self.active = None
                self.stop_at = 0
                raise ValueError("기록 실패")
        if action == "stop":
            if self.active == run:
                self.finish("success")
            elif self.last != run:
                raise ValueError("다른 시험")
        report = summarize(self.window)
        pending = (
            sum(
                1
                for _ in (self.root / (self.last or "routine")).glob("*.jsonl*")
                if not _.name.endswith(".verified.gz")
            )
            if self.last
            else 0
        )
        return dict(
            service=self.role,
            ready=self.ready() and ratio < 0.9,
            active=self.active,
            last=self.last,
            stop_at=self.stop_at,
            pressure_pct=round(100 * ratio, 1),
            backup="pending" if pending and self.backup == "synced" else self.backup,
            pending=pending,
            dropped=self.store.dropped,
            window=report,
            last_sample_age_s=round(time.monotonic() - self.last_sample)
            if self.last_sample
            else None,
        )

    def tick(self):
        self.expire()
        now = time.monotonic()
        for _ in range(512):
            try:
                arrived, row = self.inbox.get_nowait()
            except queue.Empty:
                break
            if now - arrived > 60:
                self.store.dropped += 1
            else:
                self.write(row)
        if now >= self.next_sample:
            self.next_sample = now + (5 if self.active else 60)
            try:
                self.write(self.sample.read(self.root, self.role))
                self.last_sample = now
            except (OSError, ValueError, IndexError, subprocess.SubprocessError):
                self.store.dropped += 1
                self.last_sample = None
        if self.store.dropped > self.last_loss:
            lost = self.store.dropped
            self.write(dict(event="sample_loss", dropped=lost - self.last_loss))
            self.last_loss = self.store.dropped
        if now >= self.next_summary and pressure(self.root, self.role) >= 1:
            self.next_summary = now + 60
        if now >= self.next_summary:
            self.next_summary = now + 3600
            self.store.seal("routine")
            routine = self.root / "routine"
            routine.mkdir(exist_ok=True)
            part = routine / "summary.part"
            part.write_text(
                json.dumps(
                    dict(
                        event="summary",
                        service=self.role,
                        timestamp_utc=utc(),
                        **self.hourly,
                        dropped=self.store.dropped,
                    )
                )
                + "\n"
            )
            part.rename(routine / ("summary-" + uuid.uuid4().hex + ".jsonl"))
            self.hourly = dict(count=0, http_5xx=0, http_429=0)
        if self.job and self.job.done():
            try:
                failed = self.job.result()
            except (OSError, ValueError):
                failed = True
            self.failures = self.failures + 1 if failed else 0
            if failed:
                self.next_sync = now + (60, 300, 900, 3600)[min(self.failures - 1, 3)]
            self.backup = "retry" if failed else "synced" if self.bucket else "local"
            self.job = None
        if not self.job and now >= self.next_sync:
            self.job = self.pool.submit(sync, self.root, self.role, self.bucket)
            self.next_sync = now + 60

    def close(self):
        self.running = False
        self.finish("interrupted")
        self.store.seal("routine")
        self.pool.shutdown()
        sync(self.root, self.role, self.bucket, flush=True)


def follow(node):
    if node.role.startswith("gpu-"):
        return
    unit = {
        "worker": "pingpong-worker",
        "livekit": "pingpong-livekit",
        "backend": "pingpong-api-feed",
    }[node.role]
    while node.running:
        try:
            with subprocess.Popen(
                [
                    "journalctl",
                    "-u",
                    unit + ".service",
                    "--follow",
                    "--lines=0",
                    "--output=cat",
                    "--quiet",
                ],
                stdout=subprocess.PIPE,
                stderr=subprocess.DEVNULL,
            ) as p:
                node.feed_ok = True
                for line in p.stdout:
                    data = parse(node.role, line.decode(errors="replace").strip())
                    if data:
                        node.offer(data)
                    if not node.running:
                        p.terminate()
                        break
        except OSError:
            node.store.dropped += 1
        node.feed_ok = False
        time.sleep(5)


def listen_proxy(node):
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sock:
        sock.bind(ADDRESS)
        while node.running:
            packet = sock.recv(256)
            match = EVENT.fullmatch(packet)
            if match:
                status, seconds, ms = map(int, match.groups()[:3])
                node.offer(
                    dict(
                        event="proxy",
                        status=status,
                        elapsed_ms=seconds * 1000 + ms,
                        upstream_status=int(match[4]) if match[4] and match[4] != b"-" else None,
                    )
                )


class Handler(socketserver.StreamRequestHandler):
    def handle(self):
        self.connection.settimeout(2)
        try:
            action, run, minutes = self.rfile.readline(150).decode().strip().split()
            body = self.server.node.command(action, run, int(minutes))
        except (ValueError, OSError):
            body = {"error": "rejected"}
        self.wfile.write(json.dumps(body).encode())


def serve(root, role, local=False):
    import fcntl

    os.umask(0o077)
    root.mkdir(parents=True, exist_ok=True)
    with (root / "agent.lock").open("w") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        address = root / "control.sock"
        address.unlink(missing_ok=True)
        node = Node(root, role, local)
        with socketserver.UnixStreamServer(str(address), Handler) as server:
            server.node = node
            server.timeout = 0.2
            if not local:
                threading.Thread(target=follow, args=(node,), daemon=True).start()
                if role == "backend":
                    threading.Thread(target=listen_proxy, args=(node,), daemon=True).start()
            signal.signal(signal.SIGTERM, lambda *_: setattr(node, "running", False))
            try:
                while node.running:
                    try:
                        node.tick()
                        server.handle_request()
                    except OSError:
                        node.store.dropped += 1
                        time.sleep(1)
            finally:
                node.close()
                address.unlink(missing_ok=True)


def command(root, action, run, minutes):
    with socket.socket(socket.AF_UNIX) as sock:
        sock.settimeout(8)
        sock.connect(str(root / "control.sock"))
        sock.sendall(f"{action} {run} {minutes}\n".encode())
        return json.loads(sock.makefile("rb").read(24000))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("serve", "start", "status", "stop"))
    parser.add_argument("--role", choices=ROLES, default="worker")
    parser.add_argument("--root", type=Path, default=ROOT)
    parser.add_argument("--run", default="routine")
    parser.add_argument("--minutes", type=int, default=30)
    parser.add_argument("--local", action="store_true")
    args = parser.parse_args()
    if args.action == "serve":
        serve(args.root, args.role, args.local)
    else:
        print(json.dumps(command(args.root, args.action, args.run, args.minutes)))
