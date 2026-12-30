# PP-45 개발 환경 모니터링

[설계와 결정 이력](design.md) · [터미널 실시간 조회와 AI 진단](runbook.md) · [오류 코드와 측정 기준](log-schema.md)

통역 지연과 API 오류는 기존 워커 저널과 백엔드 컨테이너 출력에 남는다. 별도의 로그 수집 서버, 제어 화면, S3 설정은 필요 없다. 아래의 메모리·API 지표 확장은 대시보드 보완용으로만 남겨 두었고 설치를 보류했다.

워커 서버에서 바로 확인하려면 다음 명령을 사용한다. 새 버전 배포 후 발생한 기록만 보인다.

```sh
journalctl -u pingpong-worker.service --since '5 minutes ago' -f -o cat | grep --line-buffered 'PP45 '
```

[서울 CloudWatch 대시보드](https://ap-northeast-2.console.aws.amazon.com/cloudwatch/home?region=ap-northeast-2#dashboards:name=pingpong-dev-operations) · [배포와 복구](../README.md) · [부하 시험 담당과 범위](../../docs/features/operations.md#observability-load)

`pingpong-dev-operations` 한 개로 최근 3시간을 본다. 인계할 때는 AWS 계정과 화면의 시간대를 확인한다. 기본 화면에는 EC2 5대의 CPU·상태 검사·네트워크와 PostgreSQL·Redis 지표가 있다. 확장 화면은 아래 수집기를 설치하고 표본을 확인한 뒤에 전환한다. 저장소를 병합해도 서버에 자동 설치되지 않는다.

## 장애 확인 순서

1. **입장 실패**가 발생한 시각을 적고 EC2 상태 검사에서 1이 찍힌 서버와 [직전 배포](https://github.com/kf-jungle/pingpong/actions)를 확인한다. 빈 구간은 데이터가 없다는 뜻이다. 서버가 중지됐는지, 수집기가 동작하는지 확인한다.
2. **API 지연·오류**가 늘면 요청 수와 5xx를 먼저 보고 같은 시간의 CPU와 가용 메모리, DB·Redis 연결 수를 비교한다. 정상 응답도 실제 입장과 재접속으로 재확인한다. 429가 많으면 프록시의 IP별 제한과 시험 환경을 확인한다.
3. **통화·통역 장애**는 LiveKit·worker·GPU 서버의 CPU와 송수신량을 대조한다. GPU 이용률, WebSocket 재접속, 통역 재생 지연은 별도 시험으로 확인한다. [통역 측정 기준](../../docs/features/operations.md)
4. **복구**는 상철님이 [서버·웹 복구 절차](../README.md)를, 영민님이 재접속·목소리 대체와 지표 회복을 확인한다. GPU 실행 환경은 지호님과 확인한다. 시각·버전·증상·조치·재시험·잔여 문제를 PP-45와 관련 시험 이슈(PP-48, PP-55)에 기록한다. 원본 요청과 인증값은 남기지 않는다.

## 비용과 부하 시험

| 항목 | 기본 | 수집기 연결 후 |
|---|---|---|
| 대시보드 | 1개, 지표 26개 | 같은 1개, 지표 참조 35개 |
| 새 사용자 지정 지표 | 없음 | 메모리 5개 + API 3개 |
| 수집기 전송 | 없음 | 31일 연속 가동 시 최대 80,352회 |
| 요청별 CloudWatch Logs 수집 | 없음 | 없음 |

- [AWS 요금표](https://aws.amazon.com/cloudwatch/pricing/)의 월 무료 범위는 대시보드 3개(각 50개 이하), 사용자 지정·상세 모니터링 지표 합계 10개, 대상 API 호출 100만 회다. 계정 전체의 기존 사용량, 다른 리전, 무료 혜택 적용 여부를 먼저 확인한다. 기존 GPU 지표 1개가 한 달 내내 유지되고 여기서 8개를 모두 쓰면 9개에 해당한다. 결제 크레딧은 이 계산에 포함하지 않는다.
- 백엔드는 1분에 한 번, 나머지 4대는 5분에 한 번이 상한이다. 백엔드도 5분마다 메모리를 같은 요청에 넣는다. 한 역할당 수집기는 한 대에서만 실행한다. 방, 사용자, 경로, 배포 버전이나 시험 ID를 차원으로 추가하지 않는다. 상세 모니터링·유료 조회 API·외부 공유·알람을 자동 활성화하지 않는다.
- 부하 시험 전 기준 구간과 시험 시작·종료 시각, 배포 버전, 방 수와 동시 인원을 기록한다. CPU가 5분 단위이므로 짧은 구간의 순간 지연은 k6 등 시험 도구의 로컬 결과로 본다. API는 IP당 초당 10건, 순간 초과 20건까지 허용하는 설정이다. 429는 5xx와 분리한다. 통역은 실제 음성 재생까지의 p50·p95를 별도로 기록한다.
- AWS 사용량은 시험 전후에 다시 확인한다. 무료 사용량 반영은 지연될 수 있다. GPU·네트워크·외부 음성 API 등 시험 자체의 비용은 별도다.

```sh
AWS_PROFILE=pingpong aws freetier get-free-tier-usage --region us-east-1 \
  --query 'freeTierUsages[?service==`AmazonCloudWatch`].[usageType,actualUsageAmount,limit]' --output table
AWS_PROFILE=pingpong aws cloudwatch list-dashboards --region ap-northeast-2 --query 'length(DashboardEntries)'
```

## 대시보드 관리

저장소 루트에서 AWS CLI v2와 Python 3.9 이상을 사용한다. 기본 실행은 읽기 전용이다. 출력에는 실제 리소스 ID가 포함되므로 공개 저장소에 저장하지 않는다. EC2 역할별 `Name` 태그가 하나씩 있고 `pingpong-dev-`로 시작하는 DB 한 대와 캐시 노드 하나가 있어야 한다. 대상이 모호하면 적용을 중단한다.

```sh
export AWS_PROFILE=pingpong
python3 -m infra.monitoring.dashboard                # 기본 화면 JSON
python3 -m infra.monitoring.dashboard --collected    # 확장 화면 JSON
```

조회에는 `ec2:DescribeInstances`, `cloudwatch:ListMetrics`가 필요하다. [콘솔 조회](https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/CloudWatch_Dashboards.html)에는 `cloudwatch:GetDashboard`, `cloudwatch:ListDashboards`와 지표 조회 권한이 필요하다. 쓰기는 지정 대시보드의 `cloudwatch:PutDashboard`만 사용한다. 최초 생성은 `--create`로 실행한다. [PutDashboard](https://docs.aws.amazon.com/AmazonCloudWatch/latest/APIReference/API_PutDashboard.html)는 화면 전체를 교체하므로 동시 편집을 피한다. 콘솔에서 별도로 수정했거나 인스턴스가 교체됐다면 자동 전환이 중단된다. 기존 구성과 새 JSON의 차이를 확인한 뒤 반영한다.

## 선택 수집기 설치와 원복

동결 해제와 리뷰 후 서버 관리자가 진행한다. EC2 인스턴스 역할에 [네임스페이스 조건](https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/iam-cw-condition-keys-namespace.html) `cloudwatch:namespace = PingPong/Dev`로 제한한 `cloudwatch:PutMetricData`가 필요하다. 기존 GPU 자동 중지 지표의 권한은 유지한다. 서버에 개인 AWS 키를 복사하지 않는다.

1. Linux에서 `/usr/bin/python3`(3.9 이상), AWS CLI v2, systemd와 서울 CloudWatch 연결을 확인한다. 각 서버에 [collector.py](collector.py)와 [서비스 파일](pingpong-metrics@.service)을 같은 커밋에서 준비한다. 아래는 백엔드 예시다. 다른 역할은 각각 `livekit`, `worker`, `gpu-l4`, `gpu-tts`로 지정한다.

   ```sh
   sudo install -D -m 0644 collector.py /opt/pingpong/monitoring/collector.py
   sudo install -m 0644 pingpong-metrics@.service /etc/systemd/system/
   sudo systemctl daemon-reload
   sudo systemctl enable --now pingpong-metrics@backend.service
   sudo systemctl status pingpong-metrics@backend.service
   ```

2. 서버 A에서만 [HTTPS 설정](../edge/conf/https.conf)과 배포 중인 `active.conf`의 차이를 확인한다. 이전 파일을 보관하고 모니터링용 `map`, `log_format`, `include`만 반영한다. 루프백 UDP 18545가 수집기에 연결된 뒤 [api.conf](api.conf)를 프록시의 `conf/metrics-enabled/api.conf`에 설치한다. 프록시 Compose 디렉터리에서 아래 검사를 통과한 경우에만 재적용한다. 기존 연결은 계속 유지한다.

   ```sh
   docker compose exec -T nginx nginx -t -c /etc/pingpong/active.conf &&
     docker compose exec -T nginx nginx -s reload -c /etc/pingpong/active.conf
   ```

3. 정상 입장·API 호출과 WebSocket 재접속을 확인한다. 5분 이상 지난 뒤 `PingPong/Dev`에서 역할별 메모리와 API 표본을 확인한다. 누락되면 `journalctl -u pingpong-metrics@backend.service`, 인스턴스 권한과 프록시 설정을 확인한다. 표본을 확인한 뒤 관리 PC의 저장소 루트에서 `AWS_PROFILE=pingpong python3 -m infra.monitoring.dashboard --update --collected`로 전환한다.
4. 원복 시 프록시에서 `api.conf`를 include 경로 밖으로 옮기고 이전 설정으로 위 검사와 reload를 수행한다. 대상 서비스만 `sudo systemctl disable --now pingpong-metrics@backend.service`처럼 중지한다. 관리 PC에서 `AWS_PROFILE=pingpong python3 -m infra.monitoring.dashboard --update`로 기본 화면을 복원한다. 기존 대시보드나 GPU 지표를 삭제할 필요가 없다.

### 측정 범위

메모리는 Linux의 `(MemTotal - MemAvailable) / MemTotal`이다. Nginx는 HTTPS `/api/v1/`의 OPTIONS 외 요청에서 최종 상태 코드와 처리 시간만 로컬로 보낸다. 파일, URL, 토큰, 음성은 수집하지 않는다. 429와 5xx도 지연 표본에 들어간다. 요청이 없는 분에는 API 지표를 보내지 않는다.

요청 수와 p95는 동일한 [Values·Counts 지표](https://docs.aws.amazon.com/AmazonCloudWatch/latest/APIReference/API_PutMetricData.html)를 사용한다. 밀리초 값을 약 10% 간격의 상한으로 올리고 최댓값은 약 22분으로 제한한다. UDP 유실, 수집기 재시작, 전송 실패 때 표본이 누락될 수 있다. 시험 도구의 실제 요청 수와 대조한다. 수집기 시험은 저장소 루트에서 `python3 -m unittest infra.tests.test_monitoring -v`와 `bash infra/smoke-proxy.sh`로 진행한다.
