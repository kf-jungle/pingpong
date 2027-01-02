import type { Member } from "../account/accountApi";
import { gameMaps, games, roomNameLimit } from "./roomApi";
import { draftValuesSchema, type DraftValues } from "./roomSchemas";
import { needsConfirmation } from "./entryWarning";
import { savedLanguages } from "./savedLanguages";

/** 이 화면이 모르는 게임과 맵은 고를 수 없으므로 찾지 못한 것으로 다룬다. */
export function knownDraft(draft: DraftValues) {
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
}
export type RoomDraft = ReturnType<typeof knownDraft>;

export const roomDraftSchema = draftValuesSchema
  .refine(({ name }) => name.length <= roomNameLimit)
  .transform(knownDraft);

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

/** 말하지 않은 값을 방 만들기와 같은 기본값으로 채운다. */
export function filledDraft(draft: RoomDraft) {
  return {
    ...draft,
    capacity: draft.capacity ?? partySize(draft.game),
    visibility: draft.visibility ?? ("private" as const),
  };
}
type FilledDraft = ReturnType<typeof filledDraft>;

/** 초안을 묻지 않고 바로 방으로 만들 수 있는지. 아니면 동의나 이전 요청 확인을 맡는 방 만들기 창으로 넘긴다. */
export function canCreateNow(member: Member | null): member is Member {
  return member?.aiProcessing === true && !needsConfirmation("create");
}

/** 계정에 저장된 이름과 언어로 바로 방을 만들 때 보내는 입장 정보 */
export function draftEntryForm(
  room: FilledDraft & { game: keyof typeof games },
  member: Member,
) {
  const saved = savedLanguages();
  const form = new FormData();
  form.set("room", room.name);
  form.set("game", room.game);
  if (room.map) form.set("map", room.map);
  form.set("capacity", String(room.capacity));
  form.set("visibility", room.visibility);
  form.set("nickname", member.nickname);
  form.set("speak_lang", member.speakLang ?? saved.speakLang);
  form.set("listen_lang", member.listenLang ?? saved.listenLang);
  form.set("terms_accepted", "on");
  form.set("ai_processing", "on");
  return form;
}
