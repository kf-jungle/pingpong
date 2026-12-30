import contextlib
import io
import json
import subprocess
import unittest
from unittest.mock import patch

from infra.monitoring import collector, dashboard


def sample(status, ms):
    return f"<190>Jan  4 05:03:02 pp_api: {status} {ms // 1000}.{ms % 1000:03d}".encode()


class CollectorTests(unittest.TestCase):
    def test_memory(self):
        """캐시를 포함한 가용 메모리를 차감하고 역할만 구분한다."""
        metric = collector.memory_metric("worker", "MemTotal:  200 kB\nMemAvailable:  60 kB\n")
        self.assertEqual(metric["Dimensions"], [{"Name": "Role", "Value": "worker"}])
        self.assertEqual(metric["Value"], 70)
        with self.assertRaises(ValueError):
            collector.memory_metric("worker", "MemTotal: 100 kB\nMemAvailable: 110 kB")

    def test_no_traffic_or_unexpected_fields(self):
        """빈 구간과 예상하지 않은 필드는 표본을 만들지 않는다."""
        minute = collector.ApiMinute()
        for packet in (sample(500, 20) + b" /api/v1/unexpected", b"", b"200 0.001"):
            minute.add(packet)
        self.assertEqual(minute.metrics(), [])
        minute.add(sample(200, 0))
        latency, errors, limited = minute.metrics()
        self.assertEqual(latency["Values"], [0])
        self.assertEqual((errors["Value"], limited["Value"]), (0, 0))

    @patch("infra.monitoring.collector.subprocess.run")
    def test_bounded_batch(self, run):
        """요청량이 늘어도 전송은 한 번이고 집계 표본은 유실하지 않는다."""
        minute = collector.ApiMinute()
        for ms in range(50000):
            minute.add(sample(200, ms))
        for status in (401, 429, 500, 503):
            minute.add(sample(status, 10))
        collector.publish(minute.metrics(), 1800000000)
        run.assert_called_once()
        args = run.call_args.args[0]
        data = json.loads(args[args.index("--metric-data") + 1])
        self.assertEqual(args[args.index("--namespace") + 1], "PingPong/Dev")
        self.assertEqual([m["MetricName"] for m in data], ["ApiDurationMs", "Api5xx", "Api429"])
        self.assertTrue(all("Dimensions" not in m and m["Timestamp"] == 1800000000 for m in data))
        latency, errors, limited = data
        self.assertLessEqual(len(latency["Values"]), 150)
        self.assertEqual(len(latency["Values"]), len(latency["Counts"]))
        self.assertEqual(sum(latency["Counts"]), 50004)
        self.assertEqual((errors["Value"], limited["Value"]), (2, 1))
        self.assertEqual(run.call_args.kwargs["env"]["AWS_MAX_ATTEMPTS"], "1")


class DashboardTests(unittest.TestCase):
    def setUp(self):
        self.instances = [(f"test-{role}", f"pingpong-dev-{role}") for role in collector.ROLES]
        self.ids = dashboard.instance_ids(self.instances)
        self.db = ["DBInstanceIdentifier", "pingpong-dev-test"]
        self.cache = ["CacheClusterId", "pingpong-dev-test", "CacheNodeId", "0001"]
        self.base = dashboard.build_dashboard(self.ids, self.db, self.cache)
        self.full = dashboard.build_dashboard(self.ids, self.db, self.cache, True)

    def test_budget(self):
        """기본 26개와 확장 35개 모두 50개 이하이며 추가 과금 대상은 최대 8종이다."""
        for body, count, custom in [(self.base, 26, 0), (self.full, 35, 8)]:
            charts = [w["properties"] for w in body["widgets"] if w["type"] == "metric"]
            metrics = [m for w in charts for m in w["metrics"]]
            names = {tuple(m[:-1]) for m in metrics if m[0] == collector.NAMESPACE}
            self.assertEqual((len(metrics), len(names)), (count, custom))
            self.assertTrue(all(w["region"] == "ap-northeast-2" for w in charts))
            self.assertTrue(all(w["period"] >= 60 and not w["liveData"] for w in charts))
        self.assertEqual({w["stat"] for w in charts if w["metrics"][0][1] == "ApiDurationMs"},
                         {"SampleCount", "p95"})

    @patch("infra.monitoring.dashboard.aws")
    def test_ambiguous_targets(self, aws):
        """중복·누락된 서버나 노드를 임의로 선택하지 않는다."""
        for rows in (self.instances[:-1], self.instances + self.instances[:1]):
            with self.assertRaises(ValueError):
                dashboard.instance_ids(rows)
        node = [{"Name": k, "Value": v} for k, v in zip(self.cache[::2], self.cache[1::2])]
        aws.return_value = [[], node[:1], node[::-1]]
        self.assertEqual(dashboard.dimensions("cache", "metric", *self.cache[::2]), self.cache)
        aws.return_value.append(node)
        with self.assertRaises(ValueError):
            dashboard.dimensions("cache", "metric", *self.cache[::2])

    @patch("infra.monitoring.dashboard.subprocess.run")
    def test_access_denied_blocks_writes(self, run):
        run.return_value = subprocess.CompletedProcess([], 1, stderr="(AccessDenied)")
        with self.assertRaises(RuntimeError):
            dashboard.apply(self.base)
        run.assert_called_once()
        self.assertIn("get-dashboard", run.call_args.args[0])

    @patch("infra.monitoring.dashboard.aws")
    def test_no_overwrite(self, aws):
        aws.return_value = {"DashboardBody": json.dumps({"widgets": []})}
        with self.assertRaises(RuntimeError):
            dashboard.apply(self.full, expected=self.base)
        aws.assert_called_once()

    @patch("infra.monitoring.dashboard.aws")
    def test_update_and_verify(self, aws):
        aws.side_effect = [{"DashboardBody": json.dumps(self.base)}, {"DashboardValidationMessages": []},
                           {"DashboardBody": json.dumps(self.full)}]
        with contextlib.redirect_stdout(io.StringIO()):
            dashboard.apply(self.full, expected=self.base)
        self.assertEqual([c.args[1] for c in aws.call_args_list],
                         ["get-dashboard", "put-dashboard", "get-dashboard"])
