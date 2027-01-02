import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { serverPath, type Server } from "./serverApi";

/** 새로 만들거나 복사한 서버를 목록에 넣는다. 창이 열려 있을 때 그 서버를 여는 함수를 돌려준다. */
export function useNewServer() {
  const client = useQueryClient();
  const navigate = useNavigate();
  return async ({ serverId }: Server) => {
    void client.invalidateQueries({ queryKey: ["notification-settings"] });
    await client.invalidateQueries({ queryKey: ["servers"] });
    // 휴대폰은 메뉴가 접혀 있어 새 서버의 채널이 보이지 않는다.
    return () =>
      void navigate(serverPath(serverId), { state: { openMenu: true } });
  };
}
