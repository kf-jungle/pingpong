# 터미널에서 통역과 API 오류 확인하기

기존 서버 접속 방법과 조회 권한을 사용한다. 명령은 해당 서버에서 실행한다. 조회할 때 서버를 켜거나 재시작하지 않는다. 기존 배포에는 새 표식이 없으므로 배포 버전과 조회 시간대를 먼저 확인한다.

## 지금 발생하는 문제 보기

워커 서버 C에서 최근 5분부터 이어서 본다. 중단은 Ctrl+C다.

```sh
journalctl -u pingpong-worker.service --since '5 minutes ago' -f -o cat | grep --line-buffered 'PP45 '
```

백엔드 서버 A에서 요청 제한과 서버 오류를 본다.

```sh
docker logs --since 5m -f pingpong-dev-backend-1 2>&1 | grep --line-buffered 'PP45_HTTP '
```

표식이 없어도 기존 터미널 로그는 그대로 조회할 수 있다. 기존 원문에는 식별자와 예외 내용이 포함될 수 있으므로 외부로 복사하지 않는다. 새 표식만으로 프로세스 중단이나 프록시에서 거절된 요청까지 확인할 수는 없다.

## 오류 코드로 좁히고 발화 한 건 따라가기

[logs.py](logs.py)는 표준 입력만 읽는다. Python 3.9 이상에서 별도 패키지 없이 실행한다. 서버에 파일이 자동 설치되지는 않는다. 아래는 파일이 있는 환경에서 실행하는 예시다. 관리 PC에서는 기존의 권한 있는 로그 조회 명령 출력을 같은 방식으로 연결한다.

```sh
journalctl -u pingpong-worker.service --since '5 minutes ago' -f -o cat | python3 logs.py --errors
docker logs --since 5m -f pingpong-dev-backend-1 2>&1 | python3 logs.py --errors
```

오류 한 줄의 발화 ID 전체를 복사해 같은 발화의 인식·언어별 합성·청자별 송출을 다시 읽는다. 요청 ID와 발화 ID는 서로 다른 범위다.

```sh
journalctl -u pingpong-worker.service --since '30 minutes ago' -o cat | python3 logs.py --id "$UTTERANCE_ID" --json
```

## AI가 확인할 순서

1. 질문의 시간 범위와 서버, 실제 실행 버전을 확인한다. 꺼진 서버나 권한이 없는 서버는 미확인으로 남긴다. 표본이 없으면 정상으로 판단하지 않는다.
2. 오류 코드, 단계, 예외 종류, 응답 상태와 남은 시간을 확인한다. 같은 발화 ID에 여러 언어와 청자가 있으므로 결과를 분리한다. [오류 코드](log-schema.md)의 확인 순서를 따른다.
3. 같은 시간대의 [기본 대시보드](README.md), 배포 기록, 필요한 서비스의 기존 저널을 대조한다. 현재 GPU 전원이나 CPU 그래프 공백만으로 과거 시간 초과 원인을 확정하지 않는다.
4. 관찰한 사실, 원인 후보와 반증, 사용자 영향, 다음 확인 항목을 구분한다. AI에게는 필요한 필드나 요약만 제공한다. 조회 중 서버 설정이나 데이터를 변경하지 않는다.

## 부하 시험과 보관

시험 도구에 시작·종료 시각과 시간대, 배포 버전, 동시 화자·청자·언어 수를 남긴다. 시험 직후 같은 구간을 조회한다. 아래 변수는 서버가 해석할 수 있는 시간대 포함 시각으로 설정한다. 요약은 입력이 끝날 때 계산하므로 `-f`를 붙이지 않는다.

```sh
set -o pipefail
journalctl -u pingpong-worker.service --since "$START" --until "$END" -o cat | python3 logs.py --summary
docker logs --since "$START" --until "$END" pingpong-dev-backend-1 2>&1 | python3 logs.py --summary
```

비교에 필요한 경우에만 같은 구간을 `--json`으로 다시 읽어 `umask 077` 설정 후 `gzip > 시험명.jsonl.gz`로 압축한다. 저장 전 조회 성공과 표본 유무를 확인한다. 기존 Docker·저널 보관 한도를 넘으면 과거 기록이 사라질 수 있다. S3 자동 업로드와 원본 삭제는 수행하지 않는다.

## 복구

조회 도구는 종료해도 통화에 영향을 주지 않는다. 앱의 로그 출력 자체가 문제라면 [직전 검증본 복구 절차](../README.md)로 해당 워커나 백엔드를 되돌리고, 다음 발화 송출과 API 응답을 확인한다.
