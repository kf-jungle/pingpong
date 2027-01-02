# 서버 C 통역 워커 자동 배포

통화 중계 설정도 바뀌었다면 [서버 B](../media/README.md)의 배포가 성공한 뒤 C를 배포한다. B의 배포가 비활성화된 경우에는 C만 배포할 수 있다. C의 워커만 교체해도 등록이 끝날 때까지 통역이 잠시 끊길 수 있다.

## 언제 실행하는가

[GitHub Actions](../../.github/workflows/ci.yml)에서 다음 조건을 모두 충족해야 C에 명령을 보낸다.

- 팀 저장소의 `main`에서 프론트엔드, 백엔드, 워커, 인프라 검사에 모두 성공했다.
- 배포를 활성화했고 `ai-worker/interpretation/worker.py`가 있다.
- `main` 푸시에서 `ai-worker/interpretation/`, `ai-worker/pyproject.toml`, `ai-worker/uv.lock`, `infra/parameters.py`를 기준으로 버전을 계산한다. GitHub Deployments의 `dev-worker`에서 최근 배포가 성공했고 버전이 같을 때만 요청을 생략한다. [연속 병합과 재시도](../media/README.md#연속-병합과-재시도) 기준은 B와 C에 각각 적용한다.

PR, 병합 대기열, 다른 브랜치에서는 배포하지 않는다. 서버가 꺼져 있으면 켜지 않는다. 다음 푸시 전에 재시도하려면 C를 켜고 **Actions → PingPong CI → Run workflow**에서 `main`과 `worker`를 고른다. 통화 중에도 바꿔야 하면 [**통화 중에도 워커 교체**](#통화-중에는-미룬다)를 함께 고른다. `worker`를 고르면 C의 이전 배포 기록과 비교하지 않고 다시 배포한다. [서버 A와 웹](../README.md#바뀐-서비스만-배포)은 푸시와 같은 기준으로 비교해 배포한다.

## 처음 연결할 때

워커는 시작할 때 서버 A의 `/actuator/health`를 확인한다. [서버 A의 사설 연결 설정과 복구 절차](server-a/README.md)에 따라 C에서 접속을 먼저 확인한다. A의 소켓과 보안 그룹은 워커 자동 배포가 변경하지 않는다.

1. **서버 담당**이 아래 설치 절차를 진행한다. 기존 서버도 기존 실행 경로를 가리키는 `worker-current` 링크와 새 서비스 파일, 배포 스크립트가 필요하다. 워커 설정을 불러오는 `infra/parameters.py`는 워커와 함께 배포한다. 서비스 파일과 배포 스크립트는 관리자가 설치한다.
2. **AWS 담당**이 [C 전용 SSM 문서](ssm-deploy-worker.yaml)를 서울 리전에 `PingPong-Dev-Deploy-Worker`로 등록한다. GitHub OIDC 신뢰 대상은 팀 저장소의 `main`으로 한정한다. 배포 역할에 이 문서와 서버 C에 한해 `ssm:SendCommand`를 허용하고 `ssm:GetCommandInvocation`으로 결과를 확인하게 한다. 임의 셸 실행이나 Parameter Store 읽기 권한은 배포 역할에 필요하지 않다.
3. **설정 담당**이 GitHub Actions 저장소 변수 `DEV_WORKER_ROLE_ARN`과 `DEV_WORKER_INSTANCE_ID`를 준비하고 연결할 때만 `DEV_WORKER_ENABLED`를 `true`로 지정한다. 미설정이면 배포하지 않는다. 애플리케이션 환경변수와는 별개이며 AWS 장기 키나 GitHub 다운로드 토큰이 필요하지 않다.

### 최초 설치 또는 기존 서버 전환

기존 워커가 실행 중이라면 통화 종료 후 작업한다. 서버에는 Git, flock, runuser, systemd 254 이상, AWS CLI v2, 환경 변수 전달을 지원하는 SSM Agent, `/usr/bin/python3.12`, `/usr/local/bin/uv`와 전용 계정·그룹 `ppworker`가 필요하다. GitHub와 패키지 저장소로 나갈 수 있어야 한다. 새 인바운드 포트는 열지 않는다.

- 기존 C의 `/opt/pingpong/ai-worker`와 `/opt/pingpong/infra/parameters.py`를 최초 복구 기준으로 사용한다. 새 서버라면 먼저 승인된 두 경로를 준비하고 워커 폴더에서 `uv sync --locked --no-dev --no-build --python /usr/bin/python3.12`로 설치한다. 로컬 `.env`와 가상 환경을 복사하지 않는다.
- [기존 로더](../parameters.py)가 서버 역할로 [워커 설정](../README.md#서울-리전-parameter-store)을 읽는다. 애플리케이션에만 전달하며 배포 스크립트는 값을 읽거나 쓰지 않는다.
- 승인된 소스의 `infra/worker`에서 root로 다음을 실행한다. 소스 디렉터리와 설치 대상은 분리한다. 기존 설치도 활성화 전에 한 번 갱신한다. 진행 중인 배포가 없어야 하며 현재 워커 디렉터리와 상위 경로는 root만 변경할 수 있어야 한다.

```bash
set -euo pipefail
root=/opt/pingpong
# 이전 버전은 재시작 간격을 늘리는 설정을 무시해, 계속 실패하면 약 20초 만에 재시작을 멈춘다.
test "$(systemctl --version | awk 'NR == 1 { print $2 }')" -ge 254
test -x "$root/ai-worker/.venv/bin/python"
test -f "$root/infra/parameters.py"
install -d -m 0755 "$root/infra/worker" "$root/worker-releases"
if [[ ! -L "$root/worker-current" ]]; then
  ln -sT "$root/ai-worker" "$root/worker-current"
fi
# 기존 설정 로더를 현재 버전에 보존하고, 기존 서비스의 경로를 버전 링크에 연결한다.
loader="$root/infra/parameters.py"
active="$root/worker-current/infra/parameters.py"
if [[ ! -L "$loader" ]]; then
  test ! -L "$root/worker-current/infra"
  install -d -m 0755 "$root/worker-current/infra"
  install -m 0644 "$loader" "$active"
  cmp "$loader" "$active"
  ln -sT "$active" "$loader.next"
  mv -Tf "$loader.next" "$loader"
fi
test "$(readlink "$loader")" = "$active"
test -f "$loader"
install -m 0644 ../release.py "$root/infra/release.py"
install -m 0644 deploy.py "$root/infra/worker/deploy.py"
systemd-analyze verify ./pingpong-worker*.service
install -m 0644 pingpong-worker*.service /etc/systemd/system/
systemctl daemon-reload
systemctl enable pingpong-worker-config.service pingpong-worker.service
systemctl restart pingpong-worker-config.service pingpong-worker.service
```

새 필수 항목은 병합 전 Parameter Store에 등록하고 서버 C 역할의 조회 권한을 준비한다. 항목 수는 병합된 로더의 정의를 따른다. 저장소 변경 없이 Parameter Store 값만 바꾸면 자동 배포되지 않는다. 워커 모듈이 없거나 배포를 켜기 전에 바뀐 로더는 첫 워커 배포에 포함된다.

실행 모듈이나 필수 의존성이 없으면 워커 서비스는 실행을 건너뛴다. 설정 검사의 `active (exited)`는 설정만 읽었다는 뜻이다. 최초 실배포에는 워커 모듈이 포함된 `main`이 필요하다.

## 통화 중에는 미룬다

새 버전을 내려받기 전과 워커를 중지하기 직전에 `http://127.0.0.1:8081/worker`에서 진행 중인 통화 수를 읽는다. 통화 중에 새 버전을 설치하면 통역이 느려질 수 있어 먼저 확인하고, 설치하는 동안 시작된 통화가 있어 다시 확인한다. [설계와 측정값](../../docs/features/PP-162.md)

| 상황 | 결과 |
|---|---|
| 통화가 없음 | 교체한다 |
| 통화가 있음 | 이전 워커를 그대로 둔다. 받은 새 버전이 있으면 지운다. Actions에는 경고가, GitHub Deployments의 `dev-worker`에는 실패와 "통화 중이라 미룸"이 남는다 |
| 통화 수를 읽지 못함 | 교체한다. 고장 난 워커를 배포로 고칠 수 있어야 한다 |
| 수동 실행에서 **통화 중에도 워커 교체**를 고름 | 통화 수를 보지 않고 교체한다. 교체하는 동안 통역이 끊기고 원음이 들린다 |

- 통화가 끝나기를 기다리지 않는다. 다음 `main` 푸시나 수동 실행 때 다시 배포한다. 워커가 바뀌지 않은 푸시여도 다시 시도한다.
- 미룬 동안 서버 A와 웹은 새 버전, 워커는 이전 버전으로 함께 돈다. 이전 워커가 읽지 못하는 형식으로 바꾸는 변경은 통화가 없을 때 배포한다.
- `deploy.py`와 SSM 문서는 자동 배포에 들어 있지 않다. `deploy.py`를 다시 설치해야 미루기가 시작되고, [SSM 문서](ssm-deploy-worker.yaml)를 다시 등록해야 "통화 중에도 워커 교체"를 쓸 수 있다. 어느 쪽을 먼저 해도 평소 배포는 계속된다.

## 교체와 복구

- CI는 실행 소스와 잠금 파일 등 위 네 경로의 Git 목록으로 계산한 버전 값만 SSM에 전달한다. [배포 스크립트](deploy.py)는 C에서 동시 실행을 잠그고 공개 저장소의 최신 `main`과 버전을 대조한다. 같은 버전이 이미 정상이면 재시작하지 않는다.
- 새 디렉터리에 의존성을 설치하고 모듈을 불러온다. 워커를 중지하기 전에 `ppworker` 계정으로 후보 로더의 `worker` 검사(복호화 없이 필수 항목과 유형 확인)를 실행한다. 이어서 실제 복호화와 후보 워커의 `load_settings()`까지 확인한다. 검사 출력은 로그에 남기지 않는다. 실패하면 기존 워커와 로더를 유지한다.
- 검사를 통과하면 워커를 중지하고 `worker-current` 링크를 한 번 교체한다. 서버 C의 `/opt/pingpong/infra/parameters.py`도 같은 버전을 가리킨다. 설정 확인 서비스와 워커가 새 버전으로 시작한다. 서버 A의 로더와 AWS 설정값은 변경하지 않는다.
- 워커 서비스가 활성 상태이고 `http://127.0.0.1:8081/`에서 LiveKit 등록 후 200과 `OK`를 반환해야 성공이다. 등록 실패 시 워커와 로더를 함께 직전 버전으로 되돌려 시작하고 배포는 실패로 기록한다. 첫 배포 전 실행 파일이 없었다면 설정 검사만 실행되는 상태로 복구한다.
- **확인**은 C에서 `readlink /opt/pingpong/worker-current`, `readlink -f /opt/pingpong/infra/parameters.py`, `systemctl is-active pingpong-worker.service`, `curl -fsS http://127.0.0.1:8081/`로 한다. 등록 성공 후에도 테스트 방에서 원음 유지와 통역 복귀를 따로 확인한다. 로그에 인증 정보나 대화 내용을 붙이지 않는다.
- **복구도 실패하면** 활성화 설정을 끄고 진행 중인 SSM 명령이 종료됐는지 확인한다. 직전 정상 경로와 서비스 상태를 확인한 뒤 문제 변경을 되돌린 PR을 검증한다. 중지나 복구가 실패하면 사용 중일 수 있는 후보 디렉터리는 남긴다. 서비스 파일이나 로더 문제라면 이전 검증본을 확인하고, 로더는 단독으로 덮어쓰지 말고 정상 워커와 함께 복구한다. 자동 복구 범위는 워커 소스, 의존성, 설정 로더다. Parameter Store 값과 권한은 별도로 복구한다.
