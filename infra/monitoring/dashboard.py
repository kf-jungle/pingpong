"""서울 개발 환경의 CloudWatch 대시보드를 렌더링하거나 적용한다."""

import argparse
import json
import subprocess
import sys

from infra.monitoring.collector import NAMESPACE, REGION, ROLES

NAME = "pingpong-dev-operations"
COLORS = ["#0073bb", "#dd6b10", "#168553", "#8957c3", "#cb4264"]


def instance_ids(instances):
    result = {}
    for role in ROLES:
        name = "pingpong-dev-" + role
        matches = [iid for iid, tag in instances if tag == name]
        if len(matches) != 1:
            raise ValueError(f"{name} 인스턴스 {len(matches)}대 발견. 태그를 확인하세요.")
        result[role] = matches[0]
    return result


def dimensions(namespace, metric, *keys):
    # 캐시 전체 집계 등 차원이 다른 시계열과 다른 환경을 섞지 않는다.
    groups = aws("cloudwatch", "list-metrics", "--namespace", namespace, "--metric-name", metric,
                 "--query", "Metrics[].Dimensions")
    matches = []
    for group in groups:
        dims = {d["Name"]: d["Value"] for d in group}
        if set(dims) == set(keys) and dims[keys[0]].startswith("pingpong-dev-"):
            matches.append([value for key in keys for value in (key, dims[key])])
    if len(matches) != 1:
        raise ValueError(f"{namespace} 대상 {len(matches)}개 발견. 구성과 지표를 확인하세요.")
    return matches[0]


def build_dashboard(ids, db, cache, collected=False):
    widgets = []
    y = 0

    def note(markdown):
        nonlocal y
        widgets.append(dict(type="text", x=0, y=y, width=24, height=2,
                            properties={"markdown": markdown}))
        y += 2

    def row(*charts):
        nonlocal y
        width = 24 // len(charts)
        for i, (title, metrics, stat, period) in enumerate(charts):
            props = dict(title=title, region=REGION, view="timeSeries", liveData=False,
                         metrics=metrics, stat=stat, period=period,
                         yAxis={"left": {"min": 0}}, legend={"position": "bottom"})
            widgets.append(dict(type="metric", x=i * width, y=y, width=width, height=6,
                                properties=props))
        y += 6

    def hosts(title, metric, stat="Average", period=300):
        lines = []
        for role, color in zip(ROLES, COLORS):
            if metric == "MemoryUsedPercent":
                key = [NAMESPACE, metric, "Role", role]
            else:
                key = ["AWS/EC2", metric, "InstanceId", ids[role]]
            lines.append([*key, {"label": role, "color": color}])
        return title, lines, stat, period

    def single(title, namespace, metric, dims, stat="Average", period=300):
        return title, [[namespace, metric, *dims, {"label": metric}]], stat, period

    status = ("메모리·API 수집기 연결용 화면입니다. 요청이 없으면 API 그래프는 비어 있습니다."
              if collected else "EC2 메모리·API 지연·오류는 수집기 연결 후 표시합니다.")
    note("## PingPong dev · 서울  /  서버 상태\n"
         "상태 검사 값이 1이면 EC2를 확인하세요. 빈 구간은 데이터가 없는 시간입니다. " + status)
    row(hosts("CPU 사용률 (%) · 5분 평균", "CPUUtilization"),
        hosts("EC2 상태 검사 실패 · 1분 최댓값", "StatusCheckFailed", "Maximum", 60))
    if collected:
        row(hosts("메모리 사용률 (%) · 5분 평균", "MemoryUsedPercent"),
            single("API 요청 수 · 1분 합계", NAMESPACE, "ApiDurationMs", [], "SampleCount", 60))
        row(single("API 응답 지연 (ms) · 1분 p95 추정", NAMESPACE, "ApiDurationMs", [], "p95", 60),
            single("API 서버 오류 (5xx) · 1분 합계", NAMESPACE, "Api5xx", [], "Sum", 60),
            single("API 요청 제한 (429) · 1분 합계", NAMESPACE, "Api429", [], "Sum", 60))
    row(hosts("네트워크 수신 (bytes) · 5분 합계", "NetworkIn", "Sum"),
        hosts("네트워크 송신 (bytes) · 5분 합계", "NetworkOut", "Sum"))
    note("## PostgreSQL · Redis  /  5분 단위\n"
         "부하 시험에서는 같은 시간의 요청 수, 지연, 연결 수와 여유 메모리를 비교하세요.")
    row(single("PostgreSQL CPU (%)", "AWS/RDS", "CPUUtilization", db),
        single("PostgreSQL 연결 수 · 최대", "AWS/RDS", "DatabaseConnections", db, "Maximum"),
        single("PostgreSQL 가용 메모리 (bytes) · 최소", "AWS/RDS", "FreeableMemory", db, "Minimum"))
    row(single("Redis 엔진 CPU (%)", "AWS/ElastiCache", "EngineCPUUtilization", cache),
        single("Redis 연결 수 · 최대", "AWS/ElastiCache", "CurrConnections", cache, "Maximum"),
        single("Redis 데이터 메모리 사용률 (%) · 최대", "AWS/ElastiCache",
               "DatabaseMemoryUsagePercentage", cache, "Maximum"))
    if sum(len(w["properties"].get("metrics", [])) for w in widgets) > 50:
        raise ValueError("대시보드당 지표 50개를 초과했습니다.")
    return {"start": "-PT3H", "periodOverride": "inherit", "widgets": widgets}


def aws(*args, allow_missing=False):
    result = subprocess.run(["aws", "--region", REGION, "--output", "json",
                             "--no-cli-pager", *args], capture_output=True, text=True, timeout=45)
    if result.returncode:
        if allow_missing and "(ResourceNotFound)" in result.stderr:
            return None
        raise RuntimeError(f"AWS {args[1]} 실패. 프로필과 권한을 확인하세요.")
    return json.loads(result.stdout)


def current():
    response = aws("cloudwatch", "get-dashboard", "--dashboard-name", NAME, allow_missing=True)
    return json.loads(response["DashboardBody"]) if response else None


def apply(body, expected=None):
    old = current()
    if old == body:
        print("같은 대시보드가 이미 있습니다.")
        return
    if old != expected:
        raise RuntimeError("기존 대시보드가 다릅니다. 변경 전 내용을 대조하세요.")
    result = aws("cloudwatch", "put-dashboard", "--dashboard-name", NAME,
                 "--dashboard-body", json.dumps(body, ensure_ascii=False))
    if result["DashboardValidationMessages"] or current() != body:
        raise RuntimeError("적용 후 검증 실패. 저장된 대시보드를 확인하세요.")
    print(f"{NAME} 적용 및 재조회 검증 성공")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    action = parser.add_mutually_exclusive_group()
    action.add_argument("--update", action="store_true", help="기본 화면과 수집기 화면 간 전환")
    action.add_argument("--create", action="store_true", help="없는 경우에만 새 대시보드 생성")
    parser.add_argument("--collected", action="store_true", help="메모리·API 그래프 포함")
    args = parser.parse_args()
    instances = aws("ec2", "describe-instances", "--filters",
                    "Name=tag:Name,Values=" + ",".join("pingpong-dev-" + r for r in ROLES),
                    "Name=instance-state-name,Values=running,stopped",
                    "--query", "Reservations[].Instances[].[InstanceId,Tags[?Key=='Name'].Value|[0]]")
    ids = instance_ids(instances)
    db = dimensions("AWS/RDS", "DatabaseConnections", "DBInstanceIdentifier")
    cache = dimensions("AWS/ElastiCache", "CurrConnections", "CacheClusterId", "CacheNodeId")
    body = build_dashboard(ids, db, cache, args.collected)
    if args.create:
        apply(body)
    elif args.update:
        apply(body, expected=build_dashboard(ids, db, cache, not args.collected))
    else:
        print(json.dumps(body, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    try:
        main()
    except (ValueError, RuntimeError, subprocess.TimeoutExpired) as error:
        sys.exit(str(error) if not isinstance(error, subprocess.TimeoutExpired) else "AWS CLI 시간 초과")
