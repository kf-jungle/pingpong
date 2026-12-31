import { z } from "zod";
import { createApi } from "../../shared/api/client";
import { sessionFetch } from "../../shared/api/session";
import { gameMaps, games, roomNameLimit } from "./roomApi";

export type Visibility = "public" | "private";

/** 문장에서 찾은 방 설정. 문장에 없던 값은 null이고, 기본값은 화면이 채운다. */
export const roomDraftSchema = z
  .object({
    name: z.string().trim().min(1).max(roomNameLimit),
    game: z.string().nullable(),
    map: z.string().nullable(),
    capacity: z.int().min(2).max(10).nullable(),
    visibility: z.enum(["public", "private"]).nullable(),
  })
  .transform((draft) => {
    // 이 화면이 모르는 게임은 고를 수 없으므로 찾지 못한 것으로 다룬다.
    const game =
      draft.game && Object.hasOwn(games, draft.game)
        ? (draft.game as keyof typeof games)
        : null;
    return {
      ...draft,
      game,
      map:
        game && draft.map && Object.hasOwn(gameMaps[game] ?? {}, draft.map)
          ? draft.map
          : null,
    };
  });
export type RoomDraft = z.infer<typeof roomDraftSchema>;

const partySizes: Record<keyof typeof games, number> = {
  pubg: 4,
  valorant: 5,
  overwatch2: 5,
  lol: 5,
  lostark: 4,
  minecraft: 4,
};
/** 인원을 적지 않았을 때 채우는 그 게임의 파티 인원 */
export function partySize(game: RoomDraft["game"]) {
  return game ? partySizes[game] : 4;
}

const api = createApi(sessionFetch);
export function draftRoom(text: string, signal: AbortSignal) {
  return api("R021", roomDraftSchema, { body: { text }, signal });
}
