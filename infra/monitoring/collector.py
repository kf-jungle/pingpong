"""개발 서버에서 메모리와 API 지표를 집계한다. 요청별 로그는 저장하지 않는다."""

import argparse
import bisect
import collections
import concurrent.futures
import json
import math
import os
import re
import socket
import subprocess
import sys
import time
from pathlib import Path

REGION = "ap-northeast-2"
NAMESPACE = "PingPong/Dev"
ROLES = ("backend", "livekit", "worker", "gpu-l4", "gpu-tts")
ADDRESS = ("127.0.0.1", 18545)
# CloudWatch의 Values/Counts 한도는 지표당 150쌍이다. 밀리초 단위로 상한에 올림한다.
BOUNDS = sorted({0} | {math.ceil(1.10 ** i) for i in range(149)})
EVENT = re.compile(rb"<\d{1,3}>[A-Z][a-z]{2} [ 0-9]\d \d\d:\d\d:\d\d pp_api: ([1-5]\d\d) (\d{1,10})\.(\d{3})(?: ([1-5]\d\d|-))?")


def memory_metric(role, meminfo):
    kb = {key: int(value) for key, value in
          re.findall(r"^(MemTotal|MemAvailable):\s+(\d+) kB$", meminfo, re.M)}
    total, available = kb["MemTotal"], kb["MemAvailable"]
    if not 0 <= available <= total or not total:
        raise ValueError("메모리 표본이 올바르지 않습니다.")
    return {"MetricName": "MemoryUsedPercent", "Unit": "Percent",
            "Dimensions": [{"Name": "Role", "Value": role}],
            "Value": 100 * (total - available) / total}


class ApiMinute:
    def __init__(self):
        self.counts = collections.Counter()
        self.errors = 0
        self.limited = 0

    def add(self, packet):
        match = EVENT.fullmatch(packet)
        if not match:
            return
        status, seconds, ms = map(int, match.groups()[:3])
        index = bisect.bisect_left(BOUNDS, seconds * 1000 + ms)
        self.counts[BOUNDS[min(index, len(BOUNDS) - 1)]] += 1
        self.errors += status >= 500
        self.limited += status == 429

    def metrics(self):
        if not self.counts:
            return []
        return [
            {"MetricName": "ApiDurationMs", "Unit": "Milliseconds",
             "Values": list(self.counts), "Counts": list(self.counts.values())},
            {"MetricName": "Api5xx", "Unit": "Count", "Value": self.errors},
            {"MetricName": "Api429", "Unit": "Count", "Value": self.limited},
        ]


def publish(metrics, timestamp):
    for metric in metrics:
        metric["Timestamp"] = timestamp
    try:
        subprocess.run(["aws", "cloudwatch", "put-metric-data", "--region", REGION,
                        "--namespace", NAMESPACE, "--metric-data", json.dumps(metrics),
                        "--no-cli-pager"], timeout=20, check=True, capture_output=True,
                       env=dict(os.environ, AWS_MAX_ATTEMPTS="1"))
    except (OSError, subprocess.SubprocessError):
        # 실패한 배치를 다시 보내면 요청 수가 중복될 수 있다.
        print("CloudWatch 전송 실패. AWS CLI, 인스턴스 역할과 연결을 확인하세요.", file=sys.stderr)


def collect(role):
    # 전송 중에도 루프백에서 수신한다. API 부하는 전송 횟수에 영향을 주지 않는다.
    backend = role == "backend"
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sock, \
            concurrent.futures.ThreadPoolExecutor(max_workers=1) as sender:
        if backend:
            sock.bind(ADDRESS)
        period = 60 if backend else 300
        minute = ApiMinute()
        end = (int(time.time()) // period + 1) * period
        while True:
            remaining = end - time.time()
            if remaining > 0:
                if not backend:
                    time.sleep(remaining)
                else:
                    sock.settimeout(remaining)
                    try:
                        minute.add(sock.recv(128))
                    except socket.timeout:
                        continue
                continue
            metrics = minute.metrics()
            minute = ApiMinute()
            if end % 300 == 0:
                metrics.append(memory_metric(role, Path("/proc/meminfo").read_text()))
            if metrics:
                sender.submit(publish, metrics, end - 1)
            end = (int(time.time()) // period + 1) * period


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("role", choices=ROLES)
    collect(parser.parse_args().role)
