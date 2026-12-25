#!/usr/bin/env bash
set -euo pipefail

dist=${1:?웹 빌드 디렉터리를 지정하세요}
bucket=${DEV_WEB_BUCKET:?}
distribution=${DEV_DISTRIBUTION_ID:?}
[[ "$bucket" =~ ^pingpong-[0-9]{12}-dev-web$ && "$distribution" =~ ^[A-Z0-9]+$ ]] || {
  echo '개발용 웹 버킷 이름과 CloudFront 배포 ID를 확인하세요.' >&2
  exit 1
}
test -s "$dist/index.html"
test -d "$dist/assets"

# 이전 페이지를 보고 있는 사용자도 기존 파일을 받을 수 있게 자산을 먼저 올리고 삭제하지 않는다.
aws s3 cp "$dist/" "s3://$bucket/" --recursive --exclude index.html --no-follow-symlinks \
  --cache-control 'public,max-age=300' --only-show-errors
aws s3 cp "$dist/index.html" "s3://$bucket/index.html" --no-follow-symlinks \
  --cache-control 'no-cache' --content-type 'text/html; charset=utf-8' --only-show-errors
invalidation=$(aws cloudfront create-invalidation --distribution-id "$distribution" \
  --paths / /index.html --query Invalidation.Id --output text)
aws cloudfront wait invalidation-completed --distribution-id "$distribution" --id "$invalidation"
