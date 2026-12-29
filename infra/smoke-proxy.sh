#!/bin/bash
set -euo pipefail
umask 077
cd "$(dirname "$0")"
work=$(mktemp -d)
project="pp11-https-$(openssl rand -hex 5)"
compose() {
    docker compose --env-file /dev/null -f "$work/compose.yaml" -f "$work/test.yaml" -p "$project" "$@"
}
clean() {
    if [[ -f "$work/test.yaml" ]]; then compose down --timeout 3 --volumes; fi
    rm -rf -- "$work"
}
trap clean EXIT
cp -R edge/conf "$work/"
cp edge/compose.yaml "$work/"
cp "$work/conf/https.conf" "$work/conf/active.conf"
mkdir "$work/webroot" "$work/tls"
cp tests/proxy_fixture.py "$work/fixture.py"
cp monitoring/collector.py "$work/collector.py"
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj '/CN=api.ping-pong.tech' \
    -addext 'subjectAltName=DNS:api.ping-pong.tech' -keyout "$work/tls/privkey.pem" -out "$work/tls/fullchain.pem" 2>/dev/null
cat > "$work/test.yaml" <<'YAML'
services:
  nginx:
    network_mode: service:fixture
    restart: "no"
  fixture:
    image: python:3.12-alpine@sha256:3ed2b2d6f92e4b4fce1ae0ea0e6759f05799626387ec288962e947565ab7d3dc
    network_mode: none
    extra_hosts:
      - "api.ping-pong.tech=127.0.0.1"
    command: ["python", "/fixture.py", "serve"]
    volumes:
      - ./fixture.py:/fixture.py:ro
      - ./collector.py:/collector.py:ro
      - ./tls/fullchain.pem:/ca.pem:ro
YAML
compose up -d
compose exec -T nginx nginx -t -c /etc/pingpong/active.conf
compose exec -T fixture python /fixture.py test

# 선택 설정을 켠 뒤에도 같은 TLS·경로·WebSocket 검사를 통과해야 한다.
mkdir -p "$work/conf/metrics-enabled"
cp monitoring/api.conf "$work/conf/metrics-enabled/"
compose exec -T nginx nginx -t -c /etc/pingpong/active.conf
compose restart --timeout 2 nginx
compose exec -T fixture python /fixture.py metrics
