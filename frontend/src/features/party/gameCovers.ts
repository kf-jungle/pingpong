import type { games } from "../room/roomApi";

// 게임은 방 생성 API가 지원하는 분류다. 서버나 파티가 존재한다고 가정하지 않는다.
export const covers = {
  pubg: "isle",
  overwatch2: "city",
  valorant: "plan",
  lol: "lanes",
  lostark: "raid",
  minecraft: "block",
} satisfies Record<keyof typeof games, string>;
