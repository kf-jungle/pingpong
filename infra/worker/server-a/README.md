# 통역 워커에서 서버 A로 연결하기

서버 C → 서버 A 사설 IPv4의 TCP 18080 → `systemd-socket-proxyd` → `127.0.0.1:8080`으로 전달한다.
서버 A의 공개 Nginx는 계속 `/internal/**`과 `/actuator/health`에 404를 반환한다.

이 소켓은 TCP 연결을 전달하므로 C에서 접근할 수 있는 HTTP 경로와 인증은 백엔드가 결정한다.
현재는 상태 조회만 확인한다. 워커 인증과 이벤트·명령 수신 구현은 별도 작업이다.

## 설치 전 확인

- 서버 A의 모든 보안 그룹을 합쳐 TCP 18080 인바운드는 **서버 C 전용 보안 그룹**에만 허용한다. 공개 인터넷, VPC 전체, 다른 서버에는 허용하지 않는다. 백엔드 8080은 루프백에만 바인딩한다.
- 소켓에서 C의 사설 IPv4 한 개를 추가로 허용한다. 호스트의 IP 필터 지원 여부와 관계없이 보안 그룹 제한을 유지한다.
- A와 C의 사설 IPv4를 EC2에서 확인한다. 주소가 바뀌면 허용 규칙과 소켓을 다시 확인한다. 워커의 기존 `API_BASE_URL`은 `http://<A의 사설 IPv4>:18080`을 가리켜야 한다. 다르면 설정 담당자에게 요청한다.

## 서버 A에 설치

이미 같은 설정이면 다시 설치할 필요가 없다. 새 서버를 구성하거나 주소가 바뀌었을 때 서버 A의 이 디렉터리에서 root 권한으로 Bash를 실행한다. 소켓을 교체하면 진행 중인 워커 요청이 끊길 수 있다. B·C 자동 배포에서는 아래 절차를 실행하지 않는다.

```bash
set -euo pipefail
read -rp '서버 A 사설 IPv4 입력 > ' backend
read -rp '서버 C 사설 IPv4 입력 > ' worker
unit=pingpong-worker-api
dest=/etc/systemd/system
work=$(mktemp -d)
python3 render_socket.py --backend "$backend" --worker "$worker" > "$work/$unit.socket"
install -m 0644 "$unit.service" "$work/"
systemd-analyze verify "$work/$unit.socket" "$work/$unit.service"
if [[ -f "$dest/$unit.socket" || -f "$dest/$unit.service" ]]; then
  mkdir "$work/previous"
  cp "$dest/$unit.socket" "$dest/$unit.service" "$work/previous/"
  echo "복구용 원본 $work/previous"
  systemctl stop "$unit.socket" "$unit.service"
fi
install -m 0644 "$work/$unit.socket" "$work/$unit.service" "$dest/"
systemctl daemon-reload
systemctl enable --now "$unit.socket"
systemctl is-active "$unit.socket"
ss -ltn 'sport = :18080'
```

18080이 A의 사설 주소에만 열렸는지 확인한다. 서비스는 연결이 들어오면 기동하고 60초 동안 사용하지 않으면 종료된다. 소켓은 계속 대기한다.

## 확인과 복구

서버 C에서 아래 명령을 실행한다. 첫 요청은 HTTP 200과 `UP`을, 두 경로는 인증 없는 `OPTIONS` 요청에 현재 401을 반환한다. 이 결과로 실제 `POST` 처리 여부를 판단할 수는 없다.

```bash
read -rp '서버 A 사설 IPv4 입력 > ' backend
curl --noproxy '*' --max-time 5 -fsS -w ' HTTP %{http_code}\n' "http://$backend:18080/actuator/health"
for route in ai-events voice-commands; do
  curl --noproxy '*' --max-time 5 -sS -X OPTIONS -o /dev/null -w "$route HTTP %{http_code}\n" \
    "http://$backend:18080/internal/$route"
done
```

연결에 실패하면 A에서 먼저 `curl -fsS http://127.0.0.1:8080/actuator/health`로 백엔드를 확인한다. 백엔드가 정상이라면 소켓 상태와 두 서버의 사설 주소, 보안 그룹을 확인한다.

- **교체 후 복구**는 A에서 `systemctl stop pingpong-worker-api.socket pingpong-worker-api.service`로 시작한다. 설치 때 출력된 복구 디렉터리의 두 파일을 `/etc/systemd/system/`에 복원하고 `systemctl daemon-reload`, `systemctl enable --now pingpong-worker-api.socket`을 실행한 뒤 C에서 다시 확인한다.
- **최초 설치 철회**는 A에서 `systemctl disable --now pingpong-worker-api.socket`과 `systemctl stop pingpong-worker-api.service`를 실행한다. 추가한 두 유닛 파일을 제거하고 `systemctl daemon-reload`를 실행한다. 이번 설치에서 추가한 18080 인바운드 규칙만 회수한다.
