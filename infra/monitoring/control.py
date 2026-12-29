"""로컬 시험 제어. --aws를 명시한 경우에만 전용 SSM 문서를 호출한다."""

import argparse
import concurrent.futures
import json
import secrets
import subprocess
import sys
import threading
import time
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from .archive import RUN
from .collector import ROLES
from .dashboard import aws, instance_ids
from .node import command


def remote(role, action, run, minutes, ids):
    if action == "status":
        doc = "PingPong-Dev-Diagnostics-Read"
        params = {}
    else:
        doc = "PingPong-Dev-Diagnostics-Control"
        params = {"action": [action], "runId": [run], "minutes": [str(minutes)]}
    cid = aws(
        "ssm",
        "send-command",
        "--instance-ids",
        ids[role],
        "--document-name",
        doc,
        "--timeout-seconds",
        "30",
        "--parameters",
        json.dumps(params),
        "--query",
        "Command.CommandId",
    )
    for _ in range(15):
        time.sleep(1)
        try:
            status, body = aws(
                "ssm",
                "get-command-invocation",
                "--command-id",
                cid,
                "--instance-id",
                ids[role],
                "--query",
                "[Status,StandardOutputContent]",
            )
        except RuntimeError:
            continue
        if status == "Success":
            return json.loads(body)
        if status not in ("Pending", "InProgress", "Delayed"):
            break
    raise RuntimeError("수집기 미응답")


def targets():
    rows = aws(
        "ec2",
        "describe-instances",
        "--filters",
        "Name=tag:Name,Values=" + ",".join("pingpong-dev-" + r for r in ROLES),
        "Name=instance-state-name,Values=running,stopped,stopping,pending",
        "--query",
        "Reservations[].Instances[].[InstanceId,Tags[?Key=='Name'].Value|[0],State.Name]",
    )
    ids = instance_ids([(i, n) for i, n, _ in rows])
    return {r: i for r, i in ids.items() if any(x == i and st == "running" for x, _, st in rows)}


class Controller:
    def __init__(self, roles, call):
        self.roles = roles
        self.call = call
        self.lock = threading.Lock()

    def execute(self, action, run, minutes):
        if (
            action not in {"start", "stop", "status"}
            or not RUN.fullmatch(run)
            or type(minutes) != int
            or not 1 <= minutes <= 60
        ):
            raise ValueError()
        if action != "status" and run == "routine":
            raise ValueError()

        def invoke(role, op):
            try:
                data = self.call(role, op, run, minutes)
                if data.get("service") != role:
                    return {"error": "rejected"}
                return data
            except (OSError, RuntimeError, subprocess.SubprocessError, ValueError, KeyError):
                return {"error": "unavailable"}

        def batch(op, roles):
            with concurrent.futures.ThreadPoolExecutor(5) as pool:
                return dict(zip(roles, pool.map(lambda r: invoke(r, op), roles)))

        with self.lock:
            if action != "start":
                return batch(action, self.roles)
            before = batch("status", self.roles)
            if any(
                not s.get("ready") or s.get("active") not in (None, run) for s in before.values()
            ):
                return before
            # 워커에서 먼저 실행권을 획득하고 일부 실패 시 같은 ID만 중지한다.
            first = invoke("worker", "start")
            if first.get("active") != run:
                return {"worker": first}
            result = {"worker": first, **batch("start", [r for r in self.roles if r != "worker"])}
            if any(s.get("active") != run for s in result.values()):
                rollback = batch("stop", self.roles)
                return {
                    role: dict(s, error="rollback" if s.get("last") == run else "check_required")
                    for role, s in rollback.items()
                }
            return result


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        return

    def reply(self, body, content):
        self.send_response(200)
        self.send_header("Content-Type", content + "; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header(
            "Content-Security-Policy",
            "default-src 'none'; connect-src 'self'; script-src 'nonce-"
            + self.server.token
            + "'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
        )
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path != "/" or self.headers.get("Host") != self.server.host:
            return self.send_error(403)
        page = Path(__file__).with_name("control.html").read_text()
        self.reply(
            page.replace("TOKEN", self.server.token).replace("MODE", self.server.mode).encode(),
            "text/html",
        )

    def do_POST(self):
        if (
            self.headers.get("Host") != self.server.host
            or self.headers.get("Origin") != "http://" + self.server.host
            or self.path != "/command"
            or self.headers.get("X-Control") != self.server.token
            or self.headers.get("Content-Type") != "application/json"
        ):
            return self.send_error(403)
        try:
            length = int(self.headers.get("Content-Length", 0))
            if not 0 < length <= 512:
                raise ValueError()
            request = json.loads(self.rfile.read(length))
            if not isinstance(request, dict):
                raise ValueError()
            result = self.server.controller.execute(
                request["action"], request["run"], request["minutes"]
            )
        except (ValueError, KeyError, TypeError):
            return self.send_error(400)
        self.reply(json.dumps(result).encode(), "application/json")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--aws", action="store_true")
    parser.add_argument("--port", type=int, default=0)
    parser.add_argument("--root", type=Path, default=Path.home() / ".pingpong" / "diagnostics")
    parser.add_argument("--open", action="store_true")
    args = parser.parse_args()
    process = None
    if args.aws:
        mapping = targets()

        def call(role, op, run, minutes):
            if role not in mapping:
                raise RuntimeError("중지 또는 미확인")
            return remote(role, op, run, minutes, mapping)

        control = Controller(ROLES, call)
    else:
        args.root.mkdir(parents=True, exist_ok=True)
        try:
            command(args.root, "status", "routine", 30)
        except (FileNotFoundError, ConnectionRefusedError):
            (args.root / "control.sock").unlink(missing_ok=True)
            process = subprocess.Popen(
                [
                    sys.executable,
                    "-m",
                    "infra.monitoring.node",
                    "serve",
                    "--local",
                    "--root",
                    str(args.root),
                ]
            )
            for _ in range(50):
                if (args.root / "control.sock").exists():
                    break
                time.sleep(0.05)
        control = Controller(
            ["worker"], lambda role, op, run, minutes: command(args.root, op, run, minutes)
        )
    try:
        with ThreadingHTTPServer(("127.0.0.1", args.port), Handler) as server:
            server.host = "127.0.0.1:" + str(server.server_port)
            server.token = secrets.token_hex(24)
            server.controller = control
            server.mode = (
                "AWS · 서울 개발 환경" if args.aws else "로컬 동작 확인 · 실제 서버 미연결"
            )
            url = "http://" + server.host + "/"
            print(url, flush=True)
            if args.open:
                webbrowser.open(url)
            server.serve_forever()
    except KeyboardInterrupt:
        return
    finally:
        if process and process.poll() is None:
            process.terminate()
            process.wait(timeout=10)


if __name__ == "__main__":
    main()
