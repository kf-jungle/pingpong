#!/usr/bin/env bash
set -euo pipefail

digest=${1:?이미지 다이제스트를 지정하세요}
instance=${DEV_BACKEND_INSTANCE_ID:?}
[[ "$digest" =~ ^sha256:[0-9a-f]{64}$ && "$instance" =~ ^i-[0-9a-f]{17}$ ]] || exit 1
command_id=$(aws ssm send-command --document-name PingPong-Dev-Deploy-Backend \
  --instance-ids "$instance" --parameters "ImageDigest=$digest" --timeout-seconds 90 \
  --query Command.CommandId --output text)
echo "SSM 명령 $command_id"

# 명령 발행 직후에는 실행 기록이 아직 없을 수 있다. 명령 출력에는 민감한 값이 있을 수 있다.
for ((attempt=0; attempt<120; attempt++)); do
  if status=$(aws ssm get-command-invocation --instance-id "$instance" \
    --command-id "$command_id" --query Status --output text 2>&1); then
    case "$status" in
      Success) exit 0 ;;
      Pending|InProgress|Delayed) ;;
      *) echo "배포 실패 ($status)" >&2; exit 1 ;;
    esac
  elif [[ "$status" != *InvocationDoesNotExist* ]]; then
    echo 'SSM 명령 상태를 조회할 수 없습니다.' >&2
    exit 1
  fi
  sleep 5
done
echo 'SSM 명령이 제한 시간 안에 완료되지 않았습니다.' >&2
exit 1
