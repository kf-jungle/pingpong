import { z } from "zod";
import { ApiError } from "../../shared/api/client";
import { request } from "../channel/serverApi";
import { memberPathId } from "../moderation/memberApi";
import { langSchema } from "../room/roomSchemas";
import { roomEnded, type RoomTermSession } from "./roomTerms";

/** 서버가 받는 용어집 이름의 길이 */
export const maxSetNameLength = 40;

const setServer = z
  .object({ server_id: memberPathId, name: z.string().regex(/\S/) })
  .transform((v) => ({ serverId: v.server_id, name: v.name }));
const glossarySet = z
  .object({
    glossary_set_id: memberPathId,
    name: z.string().regex(/\S/),
    server: setServer.nullable(),
    game: z.string().min(1).nullable(),
    term_count: z.int().positive(),
    created_at: z.iso.datetime(),
    can_delete: z.boolean(),
  })
  .transform((v) => ({
    setId: v.glossary_set_id,
    name: v.name,
    server: v.server,
    game: v.game,
    termCount: v.term_count,
    createdAt: v.created_at,
    canDelete: v.can_delete,
  }));
export type GlossarySet = z.infer<typeof glossarySet>;

const glossarySets = z
  .object({ items: z.array(glossarySet), save_to: z.array(setServer) })
  .transform((v) => ({ items: v.items, saveTo: v.save_to }));

/** 같은 탭에서 다른 계정으로 바꿔도 앞 계정의 용어집이 보이지 않게 회원마다 따로 둔다. */
export const glossarySetsKey = (userId?: string) => ["glossary-sets", userId];

export function listGlossarySets(signal?: AbortSignal) {
  return request("R049", glossarySets, { signal });
}

const setTerms = z.object({
  items: z.array(
    z
      .object({
        source_text: z.string().min(1),
        source_lang: langSchema,
        meaning: z.string().nullable(),
        translations: z.record(z.string(), z.string()),
        alias_of: z.string().nullable(),
      })
      .transform((v) => ({
        sourceText: v.source_text,
        sourceLang: v.source_lang,
        meaning: v.meaning,
        translations: v.translations,
        aliasOf: v.alias_of,
      })),
  ),
});

/** 용어집에 들어 있는 용어. 서버 용어집은 저장할 권한이 없는 멤버도 본다. */
export async function listSetTerms(setId: string, signal?: AbortSignal) {
  const params = { glossary_set_id: setId };
  return (await request("R142", setTerms, { params, signal })).items;
}

/** 지금 방에서 보이는 용어를 새 용어집으로 복사한다. 서버를 고르지 않으면 내 용어집이 된다. */
export function saveGlossarySet(
  roomId: string,
  set: { name: string; serverId?: string; game: string },
) {
  return request("R050", glossarySet, {
    body: {
      name: set.name,
      room_id: roomId,
      server_id: set.serverId,
      game: set.game,
    },
  });
}

export function deleteGlossarySet(setId: string) {
  return request("R141", z.undefined(), { params: { glossary_set_id: setId } });
}

const count = z.int().nonnegative();
/** 용어집의 용어를 방에 복사한다. 방에 이미 있는 말은 그대로 둔다. */
export function loadGlossarySet(session: RoomTermSession, setId: string) {
  return request(
    "R051",
    z.object({ added: count, kept: count, hidden: count }),
    {
      params: { room_id: session.roomId },
      headers: { Authorization: "Bearer " + session.roomToken },
      body: { glossary_set_id: setId },
    },
  );
}

const codeOf = (error: unknown) =>
  error instanceof ApiError ? error.code : undefined;

export function saveSetErrorMessage(error: unknown, toServer: boolean): string {
  switch (codeOf(error)) {
    case "FORBIDDEN":
      // 내 용어집은 방에 참여 중이면 누구나 저장한다.
      return toServer ? "이 서버에 용어집을 저장할 권한이 없어요." : roomEnded;
    case "ROOM_GAME_CHANGED":
      return "방의 게임이 바뀌어 저장하지 않았어요. 지금 게임의 용어로 저장하려면 다시 저장해 주세요.";
    case "INVALID_REQUEST":
      return "이름과 이 방의 용어를 다시 확인해 주세요.";
    case "LOGIN_REQUIRED":
      return "로그인이 풀렸어요. 다시 로그인한 뒤 저장해 주세요.";
    default:
      return "저장됐는지 확인하지 못했어요. 아래 목록을 확인해 주세요.";
  }
}

export function loadSetErrorMessage(error: unknown): string {
  switch (codeOf(error)) {
    case "FORBIDDEN":
      return "방장만 용어집을 불러올 수 있어요.";
    case "NOT_FOUND":
      return "지워졌거나 볼 수 없게 된 용어집이에요.";
    case "ROOM_TOKEN_INVALID":
      return roomEnded;
    case "INTERNAL_ERROR":
      return "불러오지 못했어요. 이 방의 용어는 그대로예요. 다시 시도해 주세요.";
    default:
      return "불러왔는지 확인하지 못했어요. 용어 목록을 확인해 주세요.";
  }
}

export function deleteSetErrorMessage(error: unknown): string {
  switch (codeOf(error)) {
    case "FORBIDDEN":
      return "이 서버의 용어집을 지울 권한이 없어요.";
    case "NOT_FOUND":
      return "이미 지워진 용어집이에요.";
    default:
      return "지워졌는지 확인하지 못했어요. 목록을 확인해 주세요.";
  }
}
