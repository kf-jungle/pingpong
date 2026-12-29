"""PP-45 읽기 전용 진단. 표본이 없으면 0으로 보간하지 않는다."""

import argparse
import csv
import gzip
import json
import math
import os
import subprocess
import tempfile
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
from itertools import chain
from pathlib import Path

from .archive import RUN
from .collector import ROLES
from .dashboard import aws
from .events import clean

KST = timezone(timedelta(hours=9))


def distributions(values):
    ordered = sorted(values)
    return {
        "n": len(values),
        **{
            f"p{n}": ordered[math.ceil(len(ordered) * n / 100) - 1] if ordered else None
            for n in (50, 95, 99)
        },
    }


STAGES = {
    "stt": ("stt_start", "stt_end"),
    "translation_wait": ("stt_end", "translation_start"),
    "translation": ("translation_start", "translation_end"),
    "tts_wait": ("tts_submit", "tts_start"),
    "tts_first": ("tts_start", "tts_first_chunk"),
    "tts_ready": ("tts_start", "tts_ready"),
    "tts_complete": ("tts_start", "tts_end"),
    "playback_queue": ("enqueued", "dequeued"),
    "capture": ("capture_start", "first_frame_accepted"),
}


def summarize(rows):
    events, errors, outcomes, releases = Counter(), Counter(), Counter(), Counter()
    metrics, stt_end = defaultdict(list), {}
    missing = dropped = 0
    hourly = Counter()
    waiting = []
    for row in rows:
        kind = row["event"]
        events[kind] += 1
        if row.get("release_sha"):
            releases[row["release_sha"]] += 1
        if row.get("outcome"):
            outcomes[kind + "." + row["outcome"]] += 1
        if row.get("error_code"):
            errors[row["error_code"]] += 1
        if kind == "proxy" and (row.get("status", 0) >= 500 or row.get("status") == 429):
            errors["proxy_" + str(row["status"])] += 1
        if kind == "summary":
            for field in ("count", "http_5xx", "http_429"):
                hourly[field] += row.get(field, 0)
        if kind == "http":
            errors["http_" + str(row.get("status"))] += 1
        if kind == "sample_loss":
            dropped += row.get("dropped", 0)
        uid = row.get("utterance_id")
        if uid and "stt_end_at_ms" in row:
            stt_end[uid] = row["stt_end_at_ms"]
        if uid and "translation_start_at_ms" in row:
            waiting.append((uid, row["translation_start_at_ms"]))
        for label, (a, b) in STAGES.items():
            start, end = row.get(a + "_at_ms"), row.get(b + "_at_ms")
            if (
                label != "translation_wait"
                and start is not None
                and end is not None
                and end >= start
            ):
                metrics[label + "_ms"].append(end - start)
        if kind == "delivery" and "first_frame_accepted_at_ms" not in row:
            missing += 1
        for name in (
            "endpoint_at_ms",
            "first_frame_accepted_at_ms",
            "device_e2e_ms",
            "elapsed_ms",
            "gpu_pct",
            "vram_used_mib",
            "cpu_pct",
            "ram_pct",
            "queue_depth",
            "rtt_ms",
            "jitter_ms",
            "packet_loss_pct",
            "speakers",
            "users",
            "rooms",
        ):
            if name in row:
                if name == "device_e2e_ms" and row.get("outcome") != "played":
                    continue
                key = name
                if kind == "host":
                    key = row.get("service", "unknown") + "." + name
                if name == "first_frame_accepted_at_ms":
                    key = row.get("path", "unknown") + ".worker_first_ms"
                if name == "elapsed_ms":
                    key = kind + "." + row.get("operation", "all") + ".elapsed_ms"
                metrics[key].append(row[name])
    for uid, t in waiting:
        if uid in stt_end and t >= stt_end[uid]:
            metrics["translation_wait_ms"].append(t - stt_end[uid])
    return dict(
        events=dict(events),
        hourly_totals=dict(hourly),
        errors=dict(errors),
        outcomes=dict(outcomes),
        dropped=dropped,
        unconfirmed_first_frames=missing,
        releases=dict(releases),
        metrics={k: distributions(v) for k, v in metrics.items()},
        coverage="observed" if events else "no_data",
    )


def history(path):
    # 이전 조사 CSV에는 시도 시각 당시의 전원 전환 이력이 없다.
    counts = defaultdict(Counter)
    with path.open(encoding="utf-8-sig") as f:
        for row in list(csv.reader(f))[1:]:
            if len(row) != 7:
                raise ValueError("CSV 필드 확인 필요")
            if row[1] not in ("STT_TIMEOUT", "TTS_TIMEOUT"):
                continue
            index = 2 if row[1] == "STT_TIMEOUT" else 3
            state = (
                "running_evidence"
                if row[index] == "정상/정상/정상" and row[index + 2] == "있음"
                else "unconfirmed"
            )
            counts[row[1]][state] += 1
    return counts


def stream(paths, start=None, end=None, sample_run=None):
    for path in paths:
        opener = gzip.open if path.suffix == ".gz" else open
        with opener(path, "rt", encoding="utf-8") as f:
            for line in f:
                try:
                    obj = json.loads(line)
                    row = clean(obj)
                    if row is None or "timestamp_utc" not in obj:
                        raise ValueError()
                    if sample_run and (
                        obj.get("test_run_id") != sample_run
                        or row["event"] not in ("device", "load")
                    ):
                        continue
                    t = datetime.fromisoformat(row["timestamp_utc"])
                    if (start and t < start) or (end and t >= end):
                        continue
                    if obj.get("service") in ROLES:
                        row["service"] = obj["service"]
                    yield row
                except (ValueError, RecursionError):
                    yield dict(event="sample_loss", dropped=1)


def load_run(root, run, start=None, end=None, bucket=None, samples=()):
    if not RUN.fullmatch(run):
        raise ValueError("실행 ID 확인 필요")
    paths = [p for p in (root / run).glob("*.jsonl*") if p.suffix in (".gz", ".jsonl")]
    with tempfile.TemporaryDirectory() as directory:
        if bucket:
            # 원격과 로컬을 합치면 같은 표본이 중복될 수 있다.
            paths = []
            for role in ROLES:
                prefix = "dev/" + role + "/"
                keys = (
                    aws(
                        "s3api",
                        "list-objects-v2",
                        "--bucket",
                        bucket,
                        "--prefix",
                        prefix,
                        "--query",
                        "Contents[].Key",
                    )
                    or []
                )
                for key in keys:
                    if (
                        len(key.split("/")) != 5
                        or key.split("/")[3] != run
                        or not key.endswith(".jsonl.gz")
                    ):
                        continue
                    path = Path(directory) / f"{len(paths)}.gz"
                    aws(
                        "s3api",
                        "get-object",
                        "--bucket",
                        bucket,
                        "--key",
                        key,
                        "--checksum-mode",
                        "ENABLED",
                        str(path),
                    )
                    paths.append(path)
        return summarize(chain(stream(sorted(paths), start, end), stream(samples, start, end, run)))


def status(hours, live=False):
    from concurrent.futures import ThreadPoolExecutor

    from .dashboard import dimensions, instance_ids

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
    end = datetime.now(timezone.utc)
    start = end - timedelta(hours=hours)
    report = {n[13:]: dict(power_now=s, model_ready="unknown") for _, n, s in rows}
    jobs = []
    for role, i in ids.items():
        for metric in ("CPUUtilization", "StatusCheckFailed", "NetworkOut"):
            jobs.append((role, "AWS/EC2", metric, ["InstanceId", i]))
    for role, ns, metrics, keys in [
        (
            "postgres",
            "AWS/RDS",
            ["DatabaseConnections", "CPUUtilization", "FreeableMemory"],
            ["DBInstanceIdentifier"],
        ),
        (
            "redis",
            "AWS/ElastiCache",
            [
                "CurrConnections",
                "ErrorCount",
                "CommandAuthorizationFailures",
                "DatabaseMemoryUsagePercentage",
                "Evictions",
            ],
            ["CacheClusterId", "CacheNodeId"],
        ),
    ]:
        report[role] = {}
        try:
            dims = dimensions(ns, metrics[0], *keys)
            jobs.extend((role, ns, m, dims) for m in metrics)
        except (ValueError, RuntimeError, subprocess.TimeoutExpired):
            report[role]["coverage"] = "unavailable"

    def query(job):
        role, ns, metric, dims = job
        stat = (
            "Maximum"
            if metric == "StatusCheckFailed"
            else "Sum"
            if metric in ("ErrorCount", "CommandAuthorizationFailures", "NetworkOut", "Evictions")
            else "Average"
        )
        args = ["Name=" + k + ",Value=" + v for k, v in zip(dims[::2], dims[1::2])]
        try:
            samples = aws(
                "cloudwatch",
                "get-metric-statistics",
                "--namespace",
                ns,
                "--metric-name",
                metric,
                "--dimensions",
                *args,
                "--period",
                "60" if metric == "StatusCheckFailed" else "300",
                "--statistics",
                stat,
                "--start-time",
                start.isoformat(),
                "--end-time",
                end.isoformat(),
                "--query",
                "Datapoints[].[Timestamp," + stat + "]",
            )
            values = [x[1] for x in samples]
            value = None
            if values:
                value = sum(values) / len(values) if stat == "Average" else sum(values)
            report[role][metric] = dict(
                samples=len(values),
                latest=max((x[0] for x in samples), default=None),
                statistic="failed_minutes" if stat == "Maximum" else stat,
                value=value,
            )
        except (RuntimeError, subprocess.TimeoutExpired):
            report[role][metric] = {"coverage": "unavailable"}

    with ThreadPoolExecutor(4) as pool:
        list(pool.map(query, jobs))
        if live:
            from .control import remote

            def read_window(role):
                if report[role]["power_now"] != "running":
                    report[role]["collector"] = {"coverage": "not_running"}
                    return
                try:
                    data = remote(role, "status", "routine", 30, ids)
                    if data.get("service") != role:
                        raise ValueError()
                    report[role]["collector"] = data
                except (RuntimeError, ValueError, OSError, subprocess.SubprocessError):
                    report[role]["collector"] = {"coverage": "unavailable"}

            list(pool.map(read_window, ids))
    return {"from": start.isoformat(), "to": end.isoformat(), "resources": report}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=["status", "latency", "errors", "compare"])
    parser.add_argument("--root", type=Path, default=Path.home() / ".pingpong" / "diagnostics")
    parser.add_argument("--hours", type=int, choices=range(1, 25), default=1)
    parser.add_argument("--from", dest="start", type=datetime.fromisoformat)
    parser.add_argument("--to", dest="end", type=datetime.fromisoformat)
    parser.add_argument("--run-id", default="routine")
    parser.add_argument("--baseline")
    parser.add_argument("--candidate")
    parser.add_argument("--history-csv", type=Path)
    parser.add_argument("--samples", type=Path, action="append", default=[])
    parser.add_argument("--live", action="store_true")
    parser.add_argument("--s3", action="store_true")
    args = parser.parse_args()
    if args.mode == "status":
        result = status(args.hours, args.live)
    elif args.history_csv:
        result = history(args.history_csv)
    else:
        if args.s3 and not os.environ.get("PP45_BUCKET"):
            parser.error("PP45_BUCKET 설정 필요")
        bucket = os.environ["PP45_BUCKET"] if args.s3 else None
        if any(t and t.tzinfo is None for t in (args.start, args.end)):
            parser.error("시간대를 지정하세요.")

        def load(run):
            end = args.end
            start = args.start
            if run == "routine":
                end = end or datetime.now(timezone.utc)
                start = start or end - timedelta(hours=args.hours)
            if start and end and start >= end:
                parser.error("시간 범위 확인 필요")
            return load_run(args.root, run, start, end, bucket, args.samples)

        if args.mode == "compare":
            if not args.baseline or not args.candidate:
                parser.error("두 실행 ID가 필요합니다.")
            result = {"baseline": load(args.baseline), "candidate": load(args.candidate)}
            result["p95_delta"] = {
                k: v["p95"] - result["baseline"]["metrics"][k]["p95"]
                for k, v in result["candidate"]["metrics"].items()
                if k in result["baseline"]["metrics"]
            }
        else:
            result = load(args.run_id)
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
