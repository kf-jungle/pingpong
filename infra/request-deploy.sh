#!/usr/bin/env bash
set -euo pipefail

case "${1:?배포 대상이 필요합니다}" in
  media) target=Media ;;
  worker) target=Worker ;;
  *) exit 1 ;;
esac
instance=${2:?인스턴스 ID가 필요합니다}
digest=${3:?배포 버전이 필요합니다}
[[ "$instance" =~ ^i-[0-9a-f]{17}$ && "$digest" =~ ^[0-9a-f]{64}$ ]] || exit 1

command_id=$(aws ssm send-command --document-name "PingPong-Dev-Deploy-$target" \
  --instance-ids "$instance" --parameters "${target}Digest=$digest" --timeout-seconds 90 \
  --query Command.CommandId --output text)
echo "$target 배포 명령 $command_id"

# 실행 기록이 바로 보이지 않을 수 있다. 명령 출력에는 설정값이 섞일 수 있어 상태만 조회한다.
for ((attempt=0; attempt<168; attempt++)); do
  if status=$(aws ssm get-command-invocation --instance-id "$instance" \
    --command-id "$command_id" --query Status --output text 2>&1); then
    case "$status" in
      Success) exit 0 ;;
      Pending|InProgress|Delayed) ;;
      *) echo "$target 배포 실패 ($status)" >&2; exit 1 ;;
    esac
  elif [[ "$status" != *InvocationDoesNotExist* ]]; then
    echo '배포 명령의 상태를 읽을 수 없습니다.' >&2
    exit 1
  fi
  sleep 5
done
echo "$target 배포 확인 시간이 지났습니다. 명령 결과를 확인하세요." >&2
exit 1
