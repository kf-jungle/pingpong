# 통역 진단과 부하 시험 기록

앱에 붙는 화면은 없다. 시험 담당자 PC에서만 제어 화면을 연다. 평소에는 기존 기본 대시보드와 허용한 오류·지연 기록을 사용한다. CloudWatch Logs 전송과 사용자 지정 지표 등록은 하지 않는다.

## 로컬에서 동작 확인

저장소 루트에서 Python 3.11 이상으로 실행한다.

```sh
python3 -m infra.monitoring.control --open
```

기본 모드는 PC에서 워커 역할 하나의 저장과 타이머를 시험한다. 서버나 실제 통화에 연결하지 않는다. 파일은 ~/.pingpong/diagnostics 아래에 남는다. 로컬 프로세스를 종료하면 함께 띄운 수집기도 종료된다.

## 읽기 전용 진단

AWS 조회 전에 대상 계정과 서울 리전, 진단 전용 프로필을 확인한다. status는 기존 EC2, RDS, Redis 지표를 조회한다. --live는 설치 후 가동 중인 서버에서만 전용 SSM 조회 문서로 최근 최대 4,096건의 요약을 추가로 가져온다. 이 요약의 범위는 --hours와 다르다.

```sh
python3 -m infra.monitoring.diagnose status --hours 1
python3 -m infra.monitoring.diagnose status --live
python3 -m infra.monitoring.diagnose errors --hours 1
python3 -m infra.monitoring.diagnose latency --run-id "$RUN_ID" --samples "$DEVICE_JSONL"
python3 -m infra.monitoring.diagnose compare --baseline "$BEFORE" --candidate "$AFTER" --s3
```

errors와 latency는 동일한 집계에서 오류와 지연을 함께 제공한다. 로컬 디렉터리는 --root로 지정한다. --s3는 PP45_BUCKET의 자료만 읽는다. 시간 범위는 시간대가 포함된 ISO 형식으로 --from 이상 --to 미만이다. 평시 기본값은 최근 1시간, 시험은 전체다. 비교는 두 시험의 공통 지표에 대해 후보 p95에서 기준 p95를 뺀다. 동시 사용자·언어 수와 시험 구간이 같은지 먼저 확인한다.

AI는 조회 시각과 출처, 실행 버전, 표본 수와 누락, 사용자 영향, 확인된 사실과 가설, 다음 확인 항목을 구분한다. 표본이 없거나 권한이 부족하면 미확인으로 남긴다. STT와 TTS 시간 초과 시 발생 시각의 전원 전환 이력, 모델 준비 신호, 큐와 요청 마감 시간을 대조한다. 현재 전원이나 CPU 표본 공백만으로 당시 중지를 단정하지 않는다. 꺼진 서버는 켜지 않는다. 원문과 자격 증명을 복사하지 않는다.

## 서버 설치 전 확인

별도 배포가 필요하다. 이 변경을 병합해도 수집기와 버킷이 설치되지 않는다.

1. 관리자가 diagnostics-stack.yaml을 검토해 전용 비공개 버킷과 SSM 문서 두 개를 준비한다. 권한은 별도다. 각 서버는 dev/자기역할/ 아래에만 s3:PutObject를 허용한다. 진단 역할은 버킷 목록과 해당 경로 읽기, EC2와 CloudWatch 조회, PingPong-Dev-Diagnostics-Read 실행 및 결과 조회만 허용한다. 시험 담당자만 Control 문서도 허용한다. 대상은 개발 서버 다섯 대로 제한하고 일반 셸 문서와 기동·삭제를 허용하지 않는다. 기존 광범위한 권한과 분리하고 거부 시험을 한다.
2. Python과 AWS CLI v2, 환경 변수 보간을 지원하는 SSM Agent를 확인한다. 서버에 로그인 불가 ppdiag 사용자와 그룹을 만들고 /opt/pingpong/infra/monitoring에 검토한 모듈을 설치한다. 코드와 상위 경로는 root만 수정하게 한다. /etc/pingpong/diagnostics.env에 PP45_BUCKET, PP45_BUCKET_OWNER, 실제 배포본의 PP45_RELEASE_SHA를 지정한다. 키를 넣지 않는다. 버킷 미설정 시 로컬에만 저장한다.
3. systemd에 pingpong-diagnostics@.service를 설치한다. backend에서만 pingpong-api-feed.service를 함께 설치한다. 이 서비스는 Docker 접근 권한으로 고정된 pingpong-dev-backend-1 로그를 필터링한다. 기존 UDP 18545 수집기와 충돌 여부, Nginx 전달, 워커와 LiveKit의 저널 접근을 확인한다. 수집기 역할은 backend, livekit, worker, gpu-l4, gpu-tts 중 서버당 하나다.
4. GPU에서는 nvidia-smi와 모델 준비 검사 연동이 필요하다. 실제 준비 검사 성공 시에만 /run/pingpong-model/ready 갱신 시각이 30초 이내가 되도록 연결한다. 두 GPU의 이 연동은 미검증이다. 준비 파일을 수동으로 만들지 않는다.
5. 유닛을 다시 읽고 서버별 수집기를 실행한 뒤 status --live와 시험 파일 하나로 수집, 재기동, 체크섬, 누락과 접근 제한을 검증한다. 운영 설치 전에는 로컬 결과만 근거로 사용한다.

## 시험 시작과 복구

설치 후 시험 담당자가 python3 -m infra.monitoring.control --aws --open 으로 연다. 실행 시 가동 중인 대상만 찾으므로 전원 변경 뒤에는 도구를 다시 연다. 준비 확인 후 상세 기록을 시작하고 다섯 대의 시험 ID가 같은지 확인한 다음 별도로 부하를 발생시킨다. 일부만 시작하면 같은 ID의 종료를 시도한다. 응답을 잃으면 상태를 다시 조회한다. 서버별 제한 시간은 기본 30분, 최대 60분이다. 종료 시점 이후 도착한 이벤트는 평시 기록에 들어갈 수 있다. 상세 기록 종료 후 누락 수와 백업 대기를 확인한다.

호스트 /var/lib/pingpong/diagnostics에 기록한다. 64MiB 또는 1시간 단위와 시험 종료 시 파일을 닫고 gzip 압축한다. 시험 파일과 시간별 요약은 백그라운드로 전송한다. 평시 상세 파일은 한도 70% 이상 또는 정상 종료 시 전송한다. 한도는 워커 2GiB, 백엔드와 LiveKit 각 1GiB, GPU 각 512MiB다. 70% 이상에서는 SHA-256이 확인된 파일부터 50% 미만까지 정리한다. 90%부터 상세 기록을 제한하고 한도 도달 또는 디스크 여유 10% 미만에서는 기록을 중지한다. 기존 Docker·저널은 별도다.

전송 실패 시 로컬 파일을 보존하며 재시도한다. 조건부 쓰기 충돌도 미검증으로 남기므로 관리자가 원격 체크섬과 경로를 대조한다. 강제 중지 시 미전송 자료가 남을 수 있다. 프로젝트 종료 시 요약과 누락을 검토하고 관리자가 보존 여부를 결정한다. 자동 만료는 없다.

복구할 때는 시험을 종료하고 해당 수집기와 백엔드 전달 유닛을 중지한다. 정상 종료 시 마지막 전송을 시도한다. 앱 영향이 있으면 해당 워커·백엔드·프록시를 직전 검증본으로 되돌린다. 기본 대시보드, 기존 서비스 로그와 미전송 파일은 유지한다.
