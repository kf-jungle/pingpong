import gzip
import json
import os
import subprocess
import tempfile
import threading
import unittest
from pathlib import Path
from unittest.mock import patch

from infra.monitoring import archive, control, diagnose, events, node

RUN = "a" * 32
OTHER = "b" * 32


class DiagnosticsTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)

    def test_device_scope(self):
        path = self.root / "device.jsonl"
        path.write_text(
            "".join(
                json.dumps(
                    dict(
                        event="device",
                        test_run_id=run,
                        timestamp_utc=events.utc(),
                        outcome=outcome,
                        device_e2e_ms=value,
                    )
                )
                + "\n"
                for run, outcome, value in (
                    (RUN, "played", 513),
                    (RUN, "unconfirmed", 999),
                    (OTHER, "played", 888),
                )
            )
        )
        report = diagnose.load_run(self.root, RUN, samples=[path])
        self.assertEqual(report["metrics"]["device_e2e_ms"]["p95"], 513)
        self.assertEqual(report["events"]["device"], 2)

    def test_privacy(self):
        """진단 경로 밖의 원문과 예상하지 않은 필드는 저장하지 않는다."""
        record = {
            "event": "utterance",
            "text": "secret",
            "utterance_id": "secret",
            "target_lang": "secret",
            "error_code": "secret",
            "source_lang": "ko",
            "stt_end_at_ms": 120,
        }
        data = events.parse("worker", json.dumps({"message": "PP45 " + json.dumps(record)}))
        self.assertNotIn("secret", json.dumps(data))
        self.assertEqual(data["source_lang"], "ko")
        self.assertEqual(data["error_code"], "other")
        self.assertIsNone(events.parse("worker", "PP45 not-json"))
        self.assertIsNone(events.parse("worker", "GET /api/v1/rooms/secret"))
        self.assertIsNone(events.parse("worker", 'PP45 {"event":[]}'))
        self.assertIsNone(events.parse("worker", 'PP45 {"event":"start"}'))
        log = events.parse(
            "backend",
            "WARN PP45_HTTP 00000000-0000-0000-0000-000000000000 RoomController.join 503 57",
        )
        self.assertEqual(events.parse("backend", "PP45 " + json.dumps(log))["status"], 503)

    def test_partial_start_is_rolled_back(self):
        """일부 서버가 거절하면 시작한 실행만 되돌린다."""
        calls = []

        def send(role, action, run, minutes):
            calls.append((role, action, run))
            if role == "livekit" and action == "start":
                raise RuntimeError()
            return dict(service=role, ready=True, active=run if action == "start" else None)

        c = control.Controller(["worker", "livekit"], send)
        c.execute("start", RUN, 5)
        self.assertIn(("worker", "stop", RUN), calls)
        with self.assertRaises(ValueError):
            c.execute("start", "../secret", 60)
        with self.assertRaises(ValueError):
            c.execute("start", RUN, 61)

    def test_agent_deadline_and_stale_stop(self):
        """중복 시작으로 만료를 늦추지 않고 지난 시험 종료로 새 시험을 끊지 않는다."""
        agent = node.Node(self.root, "worker", True)
        self.addCleanup(agent.close)
        agent.command("start", RUN, 1)
        deadline = agent.until
        agent.command("start", RUN, 30)
        self.assertEqual(agent.until, deadline)
        with self.assertRaises(ValueError):
            agent.command("start", OTHER)
        with patch("time.monotonic", return_value=deadline + 1):
            self.assertIsNone(agent.command("status")["active"])
        agent.command("start", OTHER)
        agent.command("stop", RUN)
        self.assertEqual(agent.active, OTHER)

    def test_verified_archive_only(self):
        """전송 실패와 체크섬 불일치 때 원본을 유지한다."""
        store = archive.Store(self.root, "worker")
        store.append(RUN, dict(event="error", error_code="STT_TIMEOUT", text="secret"))
        store.seal(RUN)
        with (
            patch.dict(os.environ, PP45_BUCKET_OWNER="000000000000"),
            patch.object(archive.subprocess, "run") as mock,
        ):
            mock.side_effect = subprocess.TimeoutExpired("aws", 1)
            self.assertEqual(archive.sync(self.root, "worker", "example-pp45"), 1)
            path = next(self.root.glob("*/*.jsonl.gz"))
            with gzip.open(path, "rt") as f:
                self.assertNotIn("secret", f.read())
            mock.side_effect = None
            mock.return_value.stdout = b'{"ChecksumSHA256":"bad"}'
            self.assertEqual(archive.sync(self.root, "worker", "example-pp45"), 1)
            self.assertTrue(path.exists())
            cmd = mock.call_args.args[0]
            self.assertEqual(cmd[cmd.index("--if-none-match") + 1], "*")
            mock.return_value.stdout = json.dumps(
                {"ChecksumSHA256": cmd[cmd.index("--checksum-sha256") + 1]}
            )
            self.assertEqual(archive.sync(self.root, "worker", "example-pp45"), 0)
            self.assertTrue(list(self.root.glob("*/*.verified.gz")))
        self.assertEqual(diagnose.load_run(self.root, RUN)["errors"], {"STT_TIMEOUT": 1})

    def test_parallel_delivery(self):
        """한 발화, 두 목표 언어, 세 청자를 각각 집계한다."""
        uid = "u_" + "a" * 32
        rows = [dict(event="utterance", utterance_id=uid, stt_start_at_ms=10, stt_end_at_ms=300)]
        rows.extend(
            dict(event="synthesis", utterance_id=uid, translation_start_at_ms=t) for t in (310, 330)
        )
        rows.extend(
            dict(event="delivery", path="interpreted", first_frame_accepted_at_ms=t)
            for t in (800, 1300, 1400)
        )
        result = diagnose.summarize(reversed(rows))
        self.assertEqual(result["events"], {"utterance": 1, "synthesis": 2, "delivery": 3})
        self.assertEqual(result["metrics"]["translation_wait_ms"]["p95"], 30)
        self.assertEqual(result["metrics"]["interpreted.worker_first_ms"]["p95"], 1400)
        self.assertEqual(diagnose.summarize([])["coverage"], "no_data")

    def test_storage_pressure(self):
        """디스크 부족 시 상세 표본을 버리고 유실 수를 기록한다."""
        store = archive.Store(self.root, "worker")
        with patch.object(archive, "pressure", return_value=1):
            store.append(RUN, {"event": "host"})
        self.assertEqual(store.dropped, 1)
        self.assertFalse((self.root / RUN / "active.jsonl").exists())

    def test_local_control_denies_cross_origin(self):
        """다른 출처에서 로컬 시험을 제어할 수 없다."""
        import http.client
        from http.server import ThreadingHTTPServer

        with ThreadingHTTPServer(("127.0.0.1", 0), control.Handler) as server:
            server.host = f"127.0.0.1:{server.server_port}"
            server.token = "example"
            t = threading.Thread(target=server.handle_request, daemon=True)
            t.start()
            conn = http.client.HTTPConnection(server.host, timeout=2)
            conn.request(
                "POST", "/command", "{}", {"Origin": "http://other.invalid", "X-Control": "example"}
            )
            self.assertEqual(conn.getresponse().status, 403)
            conn.close()
            t.join(2)
