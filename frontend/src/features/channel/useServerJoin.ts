import { useMutation, useQueryClient } from "@tanstack/react-query";
import { entryOutcomeUnknown } from "../room/roomApi";
import type { Server } from "./serverApi";

/** 초대 링크와 공개 서버 찾기가 함께 쓴다. 가입이 끝나면 새 서버를 바로 열 수 있다. */
export function useServerJoin<T = void>(join: (target: T) => Promise<Server>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: join,
    networkMode: "always",
    // 화면을 닫으면 초대 코드를 메모리에 남기지 않는다.
    gcTime: 0,
    // 채널을 볼 수 있는지는 알림 설정의 대상 목록으로 정한다. 새 목록을 받은 뒤 서버를 열어야 채널이 막혀 보이지 않는다.
    // 가입한 뒤 응답만 끊겼을 수 있어 결과를 모를 때도 다시 받는다.
    onSettled: async (_server, error) => {
      if (error && !entryOutcomeUnknown(error)) return;
      const settings = { queryKey: ["notification-settings"] };
      // 첫 조회가 아직 끝나지 않았으면 무효화해도 가입 전 목록을 그대로 쓴다.
      // 받은 목록이 있으면 무효화가 다시 받는다. 그때도 취소하면 알림 소켓이 옛 목록으로 대기 중인 알림을 처리한다.
      await client.cancelQueries({
        ...settings,
        predicate: (query) => query.state.data === undefined,
      });
      const again = Promise.all([
        client.invalidateQueries(settings),
        client.invalidateQueries({ queryKey: ["servers"] }),
      ]);
      // 실패는 기다리지 않고 바로 알린다.
      if (!error) await again;
    },
  });
}
