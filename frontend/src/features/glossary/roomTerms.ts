import { z } from "zod";
import { aiLimitNotice, aiLimitReached } from "../../shared/api/aiLimit";
import { ApiError, createApi } from "../../shared/api/client";
import { sessionFetch } from "../../shared/api/session";
import { langSchema, termSchema, type Lang } from "../room/roomSchemas";

export type RoomTermSession = { roomId: string; roomToken: string };

export type RoomTermInput = {
  sourceText: string;
  sourceLang: Lang;
  /** 보내지 않으면 서버에 있던 뜻을 남기고, 빈 글자를 보내면 지운다. */
  meaning?: string;
  translations: Record<string, string>;
  /** 화면에서 보고 있던 번역. 보내면 그사이 다른 사람이 고친 용어를 덮어쓰지 않는다. */
  oldTranslations: Record<string, string>;
  /** 모든 게임에서 쓸지. 보내지 않으면 새 용어는 지금 게임에서만 쓰고, 있던 용어는 그대로 둔다. */
  allGames?: boolean;
  /** 화면에서 보고 있던 방의 게임. 그사이 바뀌었으면 서버가 저장하지 않는다. */
  game: string;
  /** 팀원을 부르는 별명이면 그 사람. 번역은 서버가 닉네임으로 채운다. */
  aliasParticipantId?: string;
};

export const roomTermsKey = (roomId: string) => ["room-terms", roomId];

const request = createApi(sessionFetch);
const inRoom = ({ roomId, roomToken }: RoomTermSession) => ({
  params: { room_id: roomId },
  headers: { Authorization: "Bearer " + roomToken },
});

/** 이 방에서 등록하거나 고친 용어만 온다. 기본 용어는 들어 있지 않다. */
export async function listRoomTerms(
  session: RoomTermSession,
  signal?: AbortSignal,
) {
  const schema = z.object({ items: z.array(termSchema) });
  const { items } = await request("R042", schema, {
    ...inRoom(session),
    signal,
  });
  return items;
}

export function saveRoomTerm(session: RoomTermSession, term: RoomTermInput) {
  return request("R043", termSchema, {
    ...inRoom(session),
    body: {
      source_text: term.sourceText,
      source_lang: term.sourceLang,
      meaning: term.meaning,
      translations: term.translations,
      old_translations: term.oldTranslations,
      all_games: term.allGames,
      game: term.game,
      alias_participant_id: term.aliasParticipantId,
    },
  });
}

const defaultTermSchema = z
  .object({
    source_text: z.string().min(1),
    source_lang: langSchema,
    meaning: z.string().nullable(),
    translations: z.record(z.string(), z.string()),
  })
  .transform((v) => ({
    sourceText: v.source_text,
    sourceLang: v.source_lang,
    meaning: v.meaning,
    translations: v.translations,
  }));
/** 기본 용어. 방 용어도 이 값을 모두 갖는다. */
export type GlossaryTerm = z.infer<typeof defaultTermSchema> & {
  /** 방 용어에만 있다. 팀원을 부르는 별명이면 그 사람의 닉네임 */
  aliasOf?: string | null;
};

export const defaultTermsKey = (game: string, map: string | null) => [
  "default-terms",
  game,
  map,
];

/** 게임의 기본 용어를 한 번에 모두 받는다. 맵을 고르지 않은 방이면 모든 맵의 용어가 온다. */
export async function listDefaultTerms(
  game: string,
  map: string | null,
  signal?: AbortSignal,
) {
  const schema = z.object({ items: z.array(defaultTermSchema) });
  const { items } = await request("R041", schema, {
    query: { game, ...(map ? { map } : {}) },
    signal,
  });
  return items;
}

/** 뜻에 맞는 번역과 지금 쓰는 번역, 뜻을 받는다. 서버에 저장하지는 않는다. */
export function previewRoomTerm(
  session: RoomTermSession,
  term: {
    sourceText: string;
    sourceLang: string;
    meaning: string;
    /** 보내지 않으면 한국어 용어는 영어로, 다른 언어의 용어는 한국어로 만든다. */
    targetLang?: Lang;
  },
) {
  const translations = z.record(z.string(), z.string());
  const schema = z
    .object({
      translations,
      old_translations: translations,
      old_meaning: z.string().nullable(),
    })
    .transform((data) => ({
      translations: data.translations,
      old: { translations: data.old_translations, meaning: data.old_meaning },
    }));
  return request("R044", schema, {
    ...inRoom(session),
    body: {
      source_text: term.sourceText,
      source_lang: term.sourceLang,
      target_lang: term.targetLang,
      meaning: term.meaning,
    },
  });
}

/** 내가 들은 통역을 말한 사람에게 확인해 달라고 한다. 내용은 그 사람에게만 가고 여기로는 오지 않는다. */
export function reportUtterance(session: RoomTermSession, utteranceId: string) {
  const { headers } = inRoom(session);
  return request("R046", z.undefined(), {
    params: { room_id: session.roomId, utterance_id: utteranceId },
    headers,
  });
}

export function deleteRoomTerm(
  { roomId, roomToken }: RoomTermSession,
  termId: string,
) {
  const { headers } = inRoom({ roomId, roomToken });
  return request("R048", z.undefined(), {
    params: { room_id: roomId, term_id: termId },
    headers,
  });
}

export const roomEnded = "방 연결이 끝났어요. 초대 코드로 다시 들어와 주세요.";

export function previewErrorMessage(error: unknown): string {
  if (aiLimitReached(error))
    return `${aiLimitNotice} 번역을 알면 직접 적어 저장할 수 있어요.`;
  return error instanceof ApiError && error.code === "ROOM_TOKEN_INVALID"
    ? roomEnded
    : "번역을 만들지 못했어요. 지금 쓰는 번역은 그대로예요. 다시 시도해 주세요.";
}

export const roomGameChanged = (error: unknown) =>
  error instanceof ApiError && error.code === "ROOM_GAME_CHANGED";

export const utteranceExpired = (error: unknown) =>
  error instanceof ApiError && error.code === "UTTERANCE_EXPIRED";

export function reportErrorMessage(error: unknown): string {
  if (utteranceExpired(error))
    return "지난 말이라 확인할 수 없어요. 용어집에서 바로 고쳐 주세요.";
  if (aiLimitReached(error)) return aiLimitNotice;
  return error instanceof ApiError && error.code === "ROOM_TOKEN_INVALID"
    ? roomEnded
    : "요청하지 못했어요. 다시 눌러 주세요.";
}

export function deleteErrorMessage(error: unknown): string {
  switch (error instanceof ApiError ? error.code : undefined) {
    case "FORBIDDEN":
      return "등록한 사람이나 방장만 지울 수 있어요.";
    case "NOT_FOUND":
      return "이미 지워진 용어예요.";
    case "ROOM_GAME_CHANGED":
      return "방의 게임이 바뀌어 지우지 않았어요. 그 게임으로 돌아오면 지울 수 있어요.";
    case "ROOM_TOKEN_INVALID":
      return roomEnded;
    case "INTERNAL_ERROR":
      return "지우지 못했어요. 번역은 바뀌지 않았어요. 다시 시도해 주세요.";
    default:
      return "지워졌는지 확인하지 못했어요. 목록을 확인해 주세요.";
  }
}

export function saveErrorMessage(error: unknown): string {
  switch (error instanceof ApiError ? error.code : undefined) {
    case "TERM_CONFLICT":
      return "다른 사람이 먼저 고치거나 지웠어요. 지금 번역을 확인하고 다시 저장해 주세요.";
    case "ROOM_GAME_CHANGED":
      return "방의 게임이 바뀌어 저장하지 않았어요. 지금 게임에서 쓸 용어가 맞으면 다시 저장해 주세요.";
    case "INVALID_REQUEST":
      return "용어와 번역을 다시 확인해 주세요.";
    case "NOT_FOUND":
      return "방금 방에서 나간 사람이에요. 다른 사람을 골라 주세요.";
    case "ROOM_TOKEN_INVALID":
      return roomEnded;
    case "INTERNAL_ERROR":
      // 서버는 워커가 읽는 용어집을 바꾸지 못하면 저장도 취소한다.
      return "저장하지 못했어요. 번역은 바뀌지 않았어요. 다시 시도해 주세요.";
    default:
      // 응답을 받지 못했거나 읽지 못했으면 서버에는 저장됐을 수도 있다.
      return "저장됐는지 확인하지 못했어요. 목록을 확인하고 다시 시도해 주세요.";
  }
}
