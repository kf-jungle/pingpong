import { ConfirmDialog } from "../dm/ConfirmDialog";
import { dmError } from "../dm/dmApi";
import { useSetBlocked } from "./blockApi";
import type { Friend } from "./friendApi";

export function BlockDialog({
  person,
  close,
}: {
  person: Friend;
  close: () => void;
}) {
  const block = useSetBlocked(true);
  return (
    <ConfirmDialog
      title={`${person.nickname} #${person.tag}님을 차단할까요?`}
      confirm="차단"
      pending={block.isPending}
      error={block.isError ? dmError(block.error) : undefined}
      close={close}
      submit={() => block.mutate(person.userId, { onSuccess: close })}
    >
      <p>
        서로 메시지, 친구 요청, 파티 초대를 보낼 수 없어요. 친구라면 친구 관계도
        끊겨요. 지난 대화는 남고, 상대에게 차단했다고 알리지 않아요.
      </p>
    </ConfirmDialog>
  );
}
