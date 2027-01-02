import { createContext } from "react";

// 채팅에서는 최초 권한 안내가 입력창이나 메시지 동작을 가리지 않도록 한 줄을 배정한다.
export const PermissionHost = createContext<
  ((node: HTMLDivElement | null) => void) | null
>(null);
