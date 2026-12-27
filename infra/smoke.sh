#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

# 실제 서버 설정을 가져오지 않고, 검사할 때마다 별도의 네트워크와 볼륨을 쓴다.
export BACKEND_IMAGE="${1:?검사할 로컬 이미지 이름을 지정하세요}"
export DB_URL=jdbc:postgresql://postgres:5432/pingpong DB_USERNAME=pingpong
DB_PASSWORD=$(openssl rand -hex 24)
export DB_PASSWORD REDIS_URL=redis://redis:6379
export LIVEKIT_API_KEY=smoke LIVEKIT_API_SECRET=smoke
project="pingpong-smoke-$(openssl rand -hex 6)"

smoke_compose() {
  docker compose --env-file /dev/null -p "$project" \
    -f compose.backend.yaml -f compose.smoke.yaml "$@"
}
broken="$project:unhealthy"
cleanup() {
  smoke_compose down --volumes --timeout 10
  if docker image inspect "$broken" >/dev/null 2>&1; then
    docker image rm "$broken" >/dev/null
  fi
}
trap cleanup EXIT
docker image inspect "$BACKEND_IMAGE" >/dev/null
smoke_compose up -d --wait --wait-timeout 120
health_url=http://127.0.0.1:8080/actuator/health
result=$(smoke_compose exec -T backend wget -q -T 5 -O - "$health_url")
grep -q '"status":"UP"' <<<"$result"
echo "백엔드 기동 후 정상 응답 확인"

# API를 다시 띄우지 않고 Redis 장애와 복구를 각각 확인한다.
smoke_compose stop -t 5 redis
if result=$(smoke_compose exec -T backend wget -S -T 10 -O - "$health_url" 2>&1); then
  echo "Redis 중지 후에도 정상 응답을 받았습니다." >&2
  exit 1
fi
if ! grep -Eq 'HTTP/[0-9.]+ 503([[:space:]]|$)' <<<"$result"; then
  printf '%s\n' "$result" | sed -n -E '/HTTP\/|timed out|refused|timeout|Timeout|error:|Connection reset/p' >&2
  echo "Redis 중지 후 HTTP 503을 확인하지 못했습니다." >&2
  exit 1
fi
echo "Redis 중지 후 HTTP 503 확인"
smoke_compose start redis
for ((i=0; i<15; i++)); do
  if result=$(smoke_compose exec -T backend wget -q -T 3 -O - "$health_url") &&
    grep -q '"status":"UP"' <<<"$result"; then
    echo "Redis 재시작 후 백엔드 정상 응답 확인"
    break
  fi
  sleep 2
done
if ((i == 15)); then
  echo "Redis 재시작 후 백엔드가 복구되지 않았습니다." >&2
  exit 1
fi

# 정상 컨테이너를 교체한 후에만 실패하도록 별도 이미지의 상태 검사를 실패시킨다.
# shellcheck source=infra/deploy-backend.sh
source ./deploy-backend.sh
compose() {
  BACKEND_IMAGE="$1" smoke_compose "${@:2}"
}
before=$(smoke_compose ps -q backend)
original=$(docker inspect --format '{{.Image}}' "$before")
docker build -q --network none --build-arg "BASE=$BACKEND_IMAGE" -t "$broken" - <<'DOCKERFILE'
ARG BASE
FROM ${BASE}
HEALTHCHECK --interval=1s --timeout=1s --start-period=1s --retries=2 CMD exit 1
DOCKERFILE
status=0
rollout "$broken" "$BACKEND_IMAGE" || status=$?
# 복구 후에도 실패한 릴리스를 성공으로 오인하면 안 된다.
test "$status" -eq 1
after=$(smoke_compose ps -q backend)
test "$before" != "$after"
test "$(docker inspect --format '{{.Image}}' "$after")" = "$original"
test "$(docker inspect --format '{{.State.Health.Status}}' "$after")" = healthy
result=$(smoke_compose exec -T backend wget -q -T 5 -O - "$health_url")
grep -q '"status":"UP"' <<<"$result"
echo "롤백 검증 완료 이전 이미지 $original, 복구 후 상태 UP"
