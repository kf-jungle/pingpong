import configparser
import subprocess
import sys
import unittest
from pathlib import Path

SERVER_A = Path(__file__).resolve().parents[1] / "worker" / "server-a"


def render(backend="10.0.1.10", worker="10.0.2.20"):
    return subprocess.run(
        [sys.executable, "render_socket.py", "--backend", backend, "--worker", worker],
        cwd=SERVER_A,
        capture_output=True,
        text=True,
        timeout=5,
    )


class WorkerApiTests(unittest.TestCase):
    def test_private_listener_accepts_only_worker(self):
        result = render()
        self.assertEqual(result.returncode, 0, result.stderr)
        unit = configparser.ConfigParser()
        unit.read_string(result.stdout)
        listener = unit["Socket"]
        self.assertEqual(listener["ListenStream"], "10.0.1.10:18080")
        self.assertEqual(listener["IPAddressDeny"], "any")
        self.assertEqual(listener["IPAddressAllow"], "10.0.2.20/32")
        self.assertEqual(unit["Install"]["WantedBy"], "sockets.target")

    def test_invalid_address_never_produces_a_unit(self):
        for value in ("0.0.0.0", "127.0.0.1", "169.254.1.1", "203.0.113.7", "::", "10.0.0.0/8"):
            with self.subTest(address=value):
                for result in (render(backend=value), render(worker=value)):
                    self.assertNotEqual(result.returncode, 0)
                    self.assertEqual(result.stdout, "")
        self.assertNotEqual(render(worker="10.0.1.10").returncode, 0)

    def test_proxy_forwards_only_to_local_backend(self):
        unit = configparser.ConfigParser()
        unit.read(SERVER_A / "pingpong-worker-api.service")
        self.assertEqual(unit["Unit"]["Requires"], "pingpong-worker-api.socket")
        service = unit["Service"]
        self.assertEqual(service["IPAddressDeny"], "any")
        self.assertEqual(service["IPAddressAllow"], "127.0.0.1/32")
        self.assertEqual(service["ExecStart"].split()[-1], "127.0.0.1:8080")
