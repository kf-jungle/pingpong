import json
import subprocess
import sys
import unittest

from infra.monitoring import logs

UID = "u_" + "a" * 32
STT = "PP45 " + json.dumps(
    dict(
        event="utterance",
        utterance_id=UID,
        stt_start_at_ms=22,
        stt_end_at_ms=522,
        error_code="STT_TIMEOUT",
        timeout_scope="overall",
        text="secret",
        participant_id="secret",
    )
)
HTTP = "2026-12-30T12:05:00.100+09:00 WARN PP45_HTTP error_code=ROOM_SESSION_UNAVAILABLE status=503 operation=RoomController.join request_id=12345678-1234-1234-1234-123456789012 elapsed_ms=42"


def cli(lines, *args):
    return subprocess.check_output(
        [sys.executable, "-m", "infra.monitoring.logs", *args], text=True, input="\n".join(lines)
    )


class TerminalLogs(unittest.TestCase):
    def test_worker_and_backend(self):
        lines = ["PP45 {bad", "secret", json.dumps(dict(message=STT, room="secret")), HTTP]
        result = cli(lines, "--errors")
        self.assertNotIn("secret", result)
        self.assertIn("발화 전체", result)
        self.assertIn("operation=RoomController.join", result)
        self.assertIn("elapsed_ms=42", result)
        self.assertEqual(json.loads(cli(lines, "--json", "--id", UID))["stt_ms"], 500)

    def test_summary(self):
        rows = [STT, HTTP, 'PP45 {"event":"delivery","outcome":"unconfirmed"}']
        result = json.loads(cli(rows, "--summary"))
        self.assertEqual(result["errors"], dict(STT_TIMEOUT=1, ROOM_SESSION_UNAVAILABLE=1))
        self.assertEqual(result["metrics"]["utterance.stt_ms"], dict(n=1, p95=500))
        self.assertEqual(len(result["metrics"]), 2)
        self.assertEqual(json.loads(cli(["unrelated"], "--summary"))["coverage"], "no_data")

    def test_stream(self):
        with subprocess.Popen(
            [sys.executable, "-m", "infra.monitoring.logs", "--errors"],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            text=True,
        ) as proc:
            try:
                from select import select

                proc.stdin.write('PP45 {"event":"utterance","outcome":"success"}\n' + STT + "\n")
                proc.stdin.flush()
                self.assertTrue(select([proc.stdout], [], [], 5)[0])
                self.assertEqual(proc.stdout.readline().strip(), logs.display(logs.parse(STT)))
            finally:
                proc.terminate()
