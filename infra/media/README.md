# 서버 B 통화 중계 설정 자동 배포

[GitHub Actions](../../.github/workflows/ci.yml)는 배포를 켠 뒤 팀 저장소의 `main` 푸시에서 CI 네 항목이 통과하면 아래 세 파일을 기준으로 서버 B의 배포 버전을 계산한다. PR과 수동 실행은 B에 배포하지 않는다.

| 변경 파일 | 자동 적용 범위 |
| --- | --- |
| [livekit.yaml](livekit.yaml) | 통화 중계와 TURN을 담당하는 LiveKit |
| [caddy.json](caddy.json) | HTTPS와 TURN/TLS를 담당하는 Caddy |
| [compose.yaml](compose.yaml) | 이미지 다이제스트가 바뀐 서비스만 교체한다. 마운트·권한·명령 등 실행 방식의 변경은 거부한다. |

인증 로더, 서비스 파일, 배포 스크립트는 검토 후 관리자가 직접 설치한다. Caddy만 변경하면 LiveKit은 유지하지만 신호 연결과 TURN/TLS에 잠시 영향이 있을 수 있다. LiveKit을 재시작하면 통화가 끊길 수 있다. 두 서버가 함께 바뀌면 B가 성공한 다음 [C](../worker/README.md)를 배포한다.

## 연속 병합과 재시도

- `main`에서 실행 중인 작업은 마칠 때까지 기다린다. 대기 중이던 작업을 더 최신 실행이 대체해도 배포할 변경이 남아 있는지 서버별로 확인한다.
- 배포 작업만 `deployments: write` 권한으로 GitHub Deployments에 B는 `dev-media`, C는 `dev-worker`로 버전을 기록한다. [서버 A와 웹](../README.md#바뀐-서비스만-배포)도 같은 방식을 쓴다. AWS Systems Manager(SSM) 명령이 성공해야 해당 서버의 배포를 성공으로 기록한다. AWS 권한이나 별도 비밀 키는 추가하지 않는다.
- 각 서버의 최근 배포가 성공했고 그 버전이 현재와 같으면 AWS에 요청하지 않는다. 첫 실행이거나 최근 시도가 실패·중단됐다면 실제 서버에서 버전을 다시 대조한다. 예를 들어 B만 성공하고 C가 실패했다면 다음 웹 변경 때도 C를 다시 시도한다. GitHub 기록 조회에 실패하면 작업도 실패한다.

## 자동 배포 연결

1. 최초 설치가 끝났거나 기존 B의 설치 경로에 세 설정 파일이 있는지 확인한다. 승인된 소스의 `infra/media`에서 아래 명령을 root로 실행한다. 기존 B는 키 로더를 다시 설치할 필요가 없다.

```bash
set -euo pipefail
install -m 0644 ../release.py /opt/pingpong/infra/release.py
install -m 0600 deploy.py /opt/pingpong/infra/media/deploy.py
```

2. Git, curl, flock, Docker Compose v2, SSM Agent와 GitHub·이미지 저장소로 나가는 연결이 있어야 한다. [B 전용 SSM 문서](ssm-deploy-media.yaml)를 서울 리전에 `PingPong-Dev-Deploy-Media`로 등록한다. 팀 저장소의 `main`에서만 맡을 수 있는 배포 역할에 이 문서와 서버 B에 대한 `ssm:SendCommand`, 실행 결과 확인용 `ssm:GetCommandInvocation`을 허용한다.
3. 설정 담당자가 GitHub Actions 저장소 변수 `DEV_MEDIA_ROLE_ARN`, `DEV_MEDIA_INSTANCE_ID`를 준비하고 배포할 때만 `DEV_MEDIA_ENABLED`를 `true`로 설정한다. 변경된 설정이 이미 설치본과 같으면 재시작하지 않는다. 설정을 켜는 것만으로 배포되지 않는다.

## 설정 적용과 실패 시 복구

[배포 스크립트](deploy.py)는 검사를 통과한 버전과 공개 저장소의 최신 `main`을 대조한다. 잠금으로 중복 실행을 막고, 이미지 다운로드와 설정 검증, 기존 HTTPS와 TURN/TLS 응답 확인을 마친 뒤에만 파일을 교체한다. 인증서 저장소와 키 파일은 교체하지 않는다.

교체 후 연결 확인에 실패하면 같은 명령 안에서 이전 파일로 되돌리고 영향받은 서비스만 다시 기동한다. 복구가 성공해도 배포 결과는 실패로 기록한다. 서버 정지 등으로 명령 자체가 중단되면 자동 복구를 보장할 수 없다. 상태를 확인하고 필요하면 아래 수동 복구 절차를 따른다. B가 꺼져 있을 때는 자동으로 켜지지 않는다. 다음 푸시 전에 재시도하려면 최신 `main` 푸시의 배포 작업을 재실행한다.

## B 최초 설치

Linux 서버에 Docker Compose v2, AWS CLI v2, Python 3.9 이상, systemd와 findmnt가 필요하다. `livekit.ping-pong.tech`와 `turn.ping-pong.tech`를 B의 고정 IP에 연결한다. [LiveKit 설정](livekit.yaml)의 인터페이스 이름이 서버와 일치하는지 확인한다.

| 외부 포트 | 용도 |
| --- | --- |
| TCP 80, 443 | Caddy 인증서 발급·갱신, HTTPS, WebSocket, TURN/TLS |
| TCP 7881, UDP 7882 | WebRTC 미디어 |
| UDP 3478 | TURN/STUN |

7880과 5349는 외부에 열지 않는다. Caddy가 도메인에 따라 두 포트로 요청을 전달한다. 인증서가 저장되는 `/var/lib/pingpong-caddy`는 재설치할 때도 유지한다.

인스턴스 역할로 서울 리전의 `/pingpong/dev/livekit/LIVEKIT_API_KEY`와 `/pingpong/dev/livekit/LIVEKIT_API_SECRET` 두 SecureString을 읽을 수 있어야 한다. 키는 부팅할 때마다 `/run`의 메모리 파일에 준비한다. 키를 저장소나 로그에 남기지 않는다.

승인된 소스의 `infra/media`에서 root로 실행한다. 설치 원본과 설치 경로는 분리한다. 팀 계정인지 확인하고 계정 번호는 서버에 설치하는 사본에만 채운다.

```bash
set -euo pipefail
umask 077
account=$(env -i HOME=/nonexistent PATH=/usr/bin:/bin /usr/bin/aws --region ap-northeast-2 sts get-caller-identity --query Account --output text)
[[ "$account" =~ ^[0-9]{12}$ ]]
dest=/opt/pingpong/infra/media
install -d -m 0700 "$dest" /var/lib/pingpong-caddy /var/lib/pingpong-caddy/{data,config}
install -m 0600 compose.yaml caddy.json livekit.yaml "$dest/"
sed "s/<AWS_ACCOUNT_ID>/$account/" load-livekit-keys.py > "$dest/load-livekit-keys.py"
systemd-analyze verify ./pingpong-livekit*.service ./pingpong-livekit.path
install -m 0644 pingpong-livekit*.service pingpong-livekit.path /etc/systemd/system/
cd "$dest"
docker compose --env-file /dev/null config --quiet
systemctl daemon-reload
systemctl enable --now docker.service
docker compose --env-file /dev/null pull caddy livekit
docker compose --env-file /dev/null up -d --no-deps caddy
systemctl enable pingpong-livekit.service
systemctl enable --now pingpong-livekit.path pingpong-livekit-keys.service
```

## 상태 확인과 복구

- **B**에서 `systemctl status pingpong-livekit{.path,-keys.service,.service}`와 설치 경로의 `docker compose --env-file /dev/null ps`로 확인한다. 키 준비가 실패하면 역할 권한과 메모리 경로를 확인한다. 30초마다 다시 시도하며 기존 키를 덮어쓰지 않는다. 키가 바뀌었다면 담당자와 통화 종료를 확인한 뒤 계획된 재부팅으로 다시 읽는다.
- **B 설정 복구** 시 `systemctl stop pingpong-livekit.path pingpong-livekit.service`로 감시와 실행을 함께 멈춘다. 이전에 검증한 버전으로 설치 절차를 반복하고 Caddy 설정도 바뀌었다면 설치 경로에서 `docker compose --env-file /dev/null up -d --force-recreate --no-deps caddy`를 실행한다. 외부에서 HTTPS와 두 기기 간 통화를 확인한다.
