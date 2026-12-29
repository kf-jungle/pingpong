"""진단 파일에는 허용한 코드와 수치만 넣는다. 원본 로그를 전달하지 않는다."""

import json
import math
import re
from datetime import datetime, timezone

KINDS = {
    "utterance",
    "synthesis",
    "delivery",
    "http",
    "host",
    "proxy",
    "media",
    "error",
    "sample_loss",
    "start",
    "end",
    "device",
    "load",
    "recovery",
    "state",
    "summary",
}
CODES = {
    "STT_TIMEOUT",
    "STT_FAILED",
    "TRANSLATION_TIMEOUT",
    "TRANSLATION_FAILED",
    "TTS_TIMEOUT",
    "TTS_FAILED",
    "TimeoutError",
    "delivery_failed",
    "other",
    "redis_retry",
    "clone_fallback",
    "dispatch_failed",
    "worker_exit",
    "socket_error",
    "signal",
    "udp_mux",
    "ice",
    "track",
    "unknown",
}
ENUMS = {
    "path": {"interpreted", "original", "live", "skipped"},
    "outcome": {
        "success",
        "failed",
        "skipped",
        "empty",
        "cancelled",
        "accepted",
        "delivery_failed",
        "unconfirmed",
        "played",
        "not_played",
        "interrupted",
    },
    "failed_stage": {"stt", "translation", "tts", "delivery"},
    "timeout_scope": {"overall", "stage", "unknown"},
    "provider_mode": {"vllm", "fake", "real"},
    "end_reason": {"length_limit", "vad"},
    "requested_voice": {"clone", "default"},
    "actual_voice": {"clone", "default"},
    "level": {"WARN", "ERROR"},
    "state": {"stopped", "starting", "ready", "running", "unavailable", "unknown"},
    "phase": {"warmup", "measure", "recovery"},
}
IDS = {
    "utterance_id": r"u_[a-f0-9]{32}",
    "listener_ref": r"[a-f0-9]{32}",
    "request_id": r"[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}",
    "operation": r"(?:[A-Za-z0-9]+Controller\.[a-zA-Z0-9_]{1,80}|unknown)",
    "source_lang": r"[a-z]{2,3}(-[A-Z]{2})?",
    "target_lang": r"[a-z]{2,3}(-[A-Z]{2})?",
    "release_sha": r"[a-f0-9]{7,64}",
}
NUMBERS = set(
    """
endpoint_at_ms stt_start_at_ms stt_end_at_ms translation_start_at_ms translation_end_at_ms
tts_submit_at_ms tts_start_at_ms tts_first_chunk_at_ms tts_ready_at_ms tts_end_at_ms
enqueued_at_ms dequeued_at_ms output_attempt_at_ms capture_start_at_ms first_frame_accepted_at_ms
remaining_budget_ms stage_timeout_ms tts_budget_ms elapsed_ms target_count queue_depth
status upstream_status count cpu_pct ram_pct gpu_pct vram_used_mib vram_total_mib disk_free_mib
rx_bytes tx_bytes speakers rooms users languages reconnects jitter_ms rtt_ms packet_loss_pct
device_e2e_ms model_queue wait_ms attempts http_5xx http_429 dropped
""".split()
)


def utc():
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds")


def clean(data):
    if (
        not isinstance(data, dict)
        or not isinstance(data.get("event"), str)
        or data["event"] not in KINDS
    ):
        return None
    result = {"schema_version": 1, "event": data["event"], "timestamp_utc": utc()}
    for key, value in data.items():
        if (
            type(value) in (float, int)
            and key in NUMBERS
            and abs(value) < 2**60
            and math.isfinite(value)
        ):
            result[key] = value
        if not isinstance(value, str) or len(value) > 128:
            continue
        if key in IDS and re.fullmatch(IDS[key], value) or key in ENUMS and value in ENUMS[key]:
            result[key] = value
        elif key == "error_code":
            result[key] = value if value in CODES else "other"
        elif key == "timestamp_utc":
            try:
                t = datetime.fromisoformat(value.replace("Z", "+00:00"))
                if not t.tzinfo:
                    return None
                if t.tzinfo:
                    result[key] = t.astimezone(timezone.utc).isoformat()
            except ValueError:
                return None
    return result


def parse(role, line):
    if len(line) > 16384:
        return None
    if role in ("worker", "backend"):
        try:
            if line.startswith("{"):
                obj = json.loads(line)
                if not isinstance(obj, dict):
                    return None
                line = str(obj.get("message", obj.get("msg", "")))
            line = line.removeprefix("INFO:interpretation.diagnostics:")
            if line.startswith("PP45 "):
                data = clean(json.loads(line[5:]))
                if data and data["event"] in (
                    {"utterance", "synthesis", "delivery"}
                    if role == "worker"
                    else {"http", "error"}
                ):
                    return data
        except (ValueError, RecursionError):
            return None
        for key, code in [
            ("방 상태를 읽지 못해 다시 연결", "redis_retry"),
            ("복제음 대체 시도", "clone_fallback"),
            ("다시 배정하지 못", "dispatch_failed"),
            ("예상하지 못한 오류로 방", "worker_exit"),
        ]:
            if key in line:
                return clean(dict(event="error", error_code=code))
    if role == "backend":
        m = re.search(r"PP45_HTTP ([0-9a-f-]{36}) ([\w.]+) (429|5\d\d) (\d{1,12})$", line.strip())
        if m:
            uid, op, status, duration = m.groups()
            return clean(
                dict(
                    event="http",
                    request_id=uid,
                    operation=op,
                    status=int(status),
                    elapsed_ms=int(duration),
                )
            )
        if "방 WebSocket 전송 오류" in line:
            return clean(dict(event="error", error_code="socket_error"))
    elif role == "livekit":
        severity = re.search(r"\b(WARN|ERROR)\b", line)
        if severity:
            code = next(
                (x for x in ("signal", "udp_mux", "ice", "track") if x + ".go:" in line), "other"
            )
            return clean(dict(event="media", level=severity[1], error_code=code))
    return None
