#!/usr/bin/env bash
compose() {
  BACKEND_IMAGE="$1" python3.12 parameters.py backend -- docker compose --env-file /dev/null \
    -p pingpong-dev -f compose.backend.yaml -f compose.tls.yaml "${@:2}"
}
start_image() {
  compose "$1" up -d --no-build --pull never --wait --wait-timeout 120 backend
}

# 새 이미지가 기동하지 않으면 복구 성공 후에도 배포 작업은 실패로 보고한다.
rollout() {
  local candidate=$1 previous=$2
  printf '배포 대상 %s, 복구 대상 %s\n' "$candidate" "${previous:-없음}"
  if start_image "$candidate"; then
    echo "서버 A 정상 기동 확인 $candidate"
    return 0
  fi
  if [[ -n "$previous" && "$previous" != "$candidate" ]]; then
    echo '기동 실패, 직전 이미지로 복귀합니다.' >&2
    start_image "$previous" || { echo '직전 이미지 복구도 실패했습니다.' >&2; return 2; }
    echo "직전 이미지 복구 완료 $previous" >&2
  elif [[ -z "$previous" ]]; then
    compose "$candidate" stop backend || return 2
  fi
  return 1
}

# 통합 검사에서는 같은 교체 함수를 별도 Compose 프로젝트와 테스트 DB에서 실행한다.
if [[ "${BASH_SOURCE[0]}" != "$0" ]]; then
  return 0
fi

set -euo pipefail
umask 077
cd "$(dirname "$0")"
digest=${1:?이미지 다이제스트를 지정하세요}
[[ "$digest" =~ ^sha256:[0-9a-f]{64}$ ]] || exit 1
image="ghcr.io/kf-jungle/pingpong-backend@$digest"

exec 9>.deploy.lock
flock -n 9 || { echo '다른 배포가 진행 중입니다.' >&2; exit 1; }
test -s ../certs/ap-northeast-2-bundle.pem
test -s compose.tls.yaml
python3.12 parameters.py backend
container=$(docker ps -aq --filter label=com.docker.compose.project=pingpong-dev \
  --filter label=com.docker.compose.service=backend)
previous=''
if [[ -n "$container" ]]; then
  [[ "$container" =~ ^[a-f0-9]{12,64}$ ]] || exit 1
  previous=$(docker inspect --format '{{.Config.Image}}' "$container")
  [[ "$previous" =~ ^ghcr\.io/kf-jungle/pingpong-backend@sha256:[0-9a-f]{64}$ ]] || {
    echo '기존 컨테이너의 이미지 출처를 확인할 수 없어 배포를 중단했습니다.' >&2
    exit 1
  }
fi

# 같은 디렉터리에 pull_backend.py를 설치한다. 인증만 확인할 때는 --check-login을 쓴다.
# 인증 또는 다운로드가 실패하면 기존 컨테이너를 교체하지 않는다.
python3.12 -I pull_backend.py --digest "$digest"
rollout "$image" "$previous"
