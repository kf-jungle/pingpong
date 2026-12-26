#!/usr/bin/env bash
compose() {
  BACKEND_IMAGE="$1" docker compose --env-file /dev/null \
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
# 중지된 컨테이너는 정상 기동한 적이 없을 수 있으므로 성공 기록만 신뢰한다.
known_good=.last-good-backend-image
previous=''
if [[ -e "$known_good" || -L "$known_good" ]]; then
  [[ -f "$known_good" && ! -L "$known_good" ]] || exit 1
  previous=$(<"$known_good")
  [[ "$previous" =~ ^ghcr\.io/kf-jungle/pingpong-backend@sha256:[0-9a-f]{64}$ ]] || {
    echo '직전 정상 이미지 기록이 잘못되어 배포를 중단했습니다.' >&2
    exit 1
  }
fi

# 배포 전에 기록을 쓸 수 있는지 확인하고, 정상 기동 전에는 기존 기록을 바꾸지 않는다.
record_tmp=$(mktemp "${known_good}.XXXXXX")
trap 'rm -f -- "$record_tmp"' EXIT
printf '%s\n' "$image" > "$record_tmp"

# 같은 디렉터리에 pull_backend.py를 설치한다. 인증만 확인할 때는 --check-login을 쓴다.
# 인증 또는 다운로드가 실패하면 기존 컨테이너를 교체하지 않는다.
# 다운로드 프로세스에는 앱 설정을 전달하지 않는다.
python3.12 -I pull_backend.py --digest "$digest"

# 설정을 한 번만 읽어 교체와 복구에 동일한 환경으로 전달한다. 비밀값은 파일에 쓰지 않는다.
# shellcheck disable=SC2016
python3.12 parameters.py backend bash -c 'set -euo pipefail; source ./deploy-backend.sh; rollout "$@"' -- "$image" "$previous"
# rollout이 실패하면 set -e로 종료하므로 정상 기동한 새 이미지만 기록된다.
mv -f -- "$record_tmp" "$known_good"
