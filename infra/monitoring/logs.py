"""journalctl 또는 docker logs의 PP45 기록을 한 줄씩 읽는다. 서버나 저장소에 직접 접근하지 않는다."""

import argparse
import json
import re
import sys
from collections import Counter, defaultdict

HTTP = re.compile(
    r"PP45_HTTP error_code=(?P<error_code>[A-Z0-9_]+) status=(?P<status>429|5\d\d) "
    r"operation=(?P<operation>[\w.]+) request_id=(?P<request_id>[a-f0-9-]{36}) elapsed_ms=(?P<elapsed_ms>\d{1,15})$"
)
LABELS = set(
    """event outcome failed_stage error_code cause_type timeout_scope path provider_mode
source_lang target_lang requested_voice actual_voice end_reason action""".split()
)
TIMES = set(
    """endpoint_at_ms stt_start_at_ms stt_end_at_ms translation_start_at_ms translation_end_at_ms
tts_submit_at_ms tts_start_at_ms tts_first_chunk_at_ms tts_ready_at_ms tts_end_at_ms
enqueued_at_ms dequeued_at_ms output_attempt_at_ms capture_start_at_ms first_frame_accepted_at_ms
remaining_budget_ms stage_timeout_ms tts_budget_ms target_count queue_depth upstream_status
directive_ms is_urgent is_cancel active_translations""".split()
)
STAGES = {
    "stt_ms": ("stt_start", "stt_end"),
    "translation_ms": ("translation_start", "translation_end"),
    "tts_first_ms": ("tts_start", "tts_first_chunk"),
    # DB의 stage_ms.tts와 같은 구간이다. 목소리 조회 시간도 들어 있다.
    "tts_ready_ms": ("tts_submit", "tts_ready"),
    "queue_ms": ("enqueued", "dequeued"),
}


def parse(line):
    if "PP45" not in line or len(line) > 16384:
        return None
    line = line.strip()
    if m := HTTP.search(line):
        row = m.groupdict()
        row.update(event="http", status=int(row["status"]), elapsed_ms=int(row["elapsed_ms"]))
        if t := re.match(r"\d{4}-\d\d-\d\dT[0-9:.+Z-]+", line):
            row["timestamp"] = t[0]
        return row
    try:
        if line.startswith("{"):
            outer = json.loads(line)
            if not isinstance(outer, dict):
                return None
            line = str(outer.get("message", outer.get("msg", "")))
        data = json.loads(line.split("PP45 ", 1)[1])
    except (ValueError, IndexError, RecursionError):
        return None
    if not isinstance(data, dict) or data.get("event") not in (
        "utterance",
        "synthesis",
        "delivery",
    ):
        return None
    row = {}
    for key, value in data.items():
        if key in TIMES and type(value) is int:
            row[key] = value
        if isinstance(value, str) and len(value) <= 64:
            if (
                key in LABELS
                and re.fullmatch(r"[a-zA-Z0-9_-]+", value)
                or key == "utterance_id"
                and re.fullmatch(r"u_[0-9a-f]{32}", value)
                or key == "listener_ref"
                and re.fullmatch(r"[0-9a-f]{32}", value)
                or key == "timestamp_utc"
                and re.fullmatch(r"[0-9T:.+Z-]+", value)
            ):
                row[key] = value
    for name, (a, b) in STAGES.items():
        start, end = row.get(a + "_at_ms"), row.get(b + "_at_ms")
        if start is not None and end is not None and end >= start:
            row[name] = end - start
    return row


def hint(row):
    code = row.get("error_code", "")
    if row.get("timeout_scope") == "overall":
        return "발화 전체 제한 초과. 앞 단계 소요 시간과 남은 시간을 확인하세요."
    if row.get("upstream_status"):
        return "모델 서버가 HTTP 오류를 반환했습니다. 해당 시각의 상태 코드를 확인하세요."
    if row.get("cause_type") in (
        "ClientConnectorError",
        "ConnectionRefusedError",
        "ClientConnectorDNSError",
    ):
        return "연결 실패. 당시 서버 상태, 주소와 포트를 확인하세요."
    if code.endswith("_TIMEOUT"):
        return "시간 초과. 모델 준비 상태와 큐를 확인하세요. 전원 상태는 미확인입니다."
    return {
        "DELIVERY_FAILED": "청자 트랙과 첫 프레임 수락 여부를 확인하세요.",
        "TRACK_CHANGED": "퇴장·재접속이나 통역 해제 시점과 대조하세요.",
        "ROOM_SESSION_UNAVAILABLE": "방 세션 저장소의 연결 상태를 확인하세요.",
        "TRANSLATION_EMPTY": "번역 결과가 비었습니다.",
    }.get(code, "")


def display(row):
    keys = [
        "timestamp_utc",
        "timestamp",
        "event",
        "error_code",
        "failed_stage",
        "cause_type",
        "upstream_status",
        "status",
        "operation",
        "utterance_id",
        "request_id",
        "target_lang",
        "outcome",
        "path",
        *STAGES,
    ]
    message = " ".join(f"{k}={row[k]}" for k in dict.fromkeys([*keys, *row]) if k in row)
    return message + (" | " + tip if (tip := hint(row)) else "")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--errors", action="store_true", help="오류 코드가 있는 기록만 출력")
    parser.add_argument("--id", help="발화 또는 요청 ID 전체")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--json", action="store_true", help="AI 분석용 JSONL")
    mode.add_argument(
        "--summary", action="store_true", help="입력이 끝나면 오류 수와 구간별 p95 출력"
    )
    args = parser.parse_args()
    counts, errors, metrics = Counter(), Counter(), defaultdict(list)
    for line in sys.stdin:
        row = parse(line)
        if not row or (args.errors and not row.get("error_code")):
            continue
        if args.id and args.id not in (row.get("utterance_id"), row.get("request_id")):
            continue
        if not args.summary:
            print(json.dumps(row) if args.json else display(row), flush=True)
            continue
        counts[row["event"]] += 1
        if code := row.get("error_code"):
            errors[code] += 1
        for key in (*STAGES, "first_frame_accepted_at_ms", "elapsed_ms"):
            if key in row:
                group = row.get("path", row.get("operation", row["event"]))
                metrics[group + "." + key].append(row[key])
    if args.summary:
        print(
            json.dumps(
                dict(
                    events=counts,
                    errors=errors,
                    coverage="observed" if counts else "no_data",
                    metrics={
                        k: dict(n=len(v), p95=sorted(v)[(95 * len(v) - 1) // 100])
                        for k, v in metrics.items()
                    },
                )
            )
        )


if __name__ == "__main__":
    main()
