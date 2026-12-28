import type { RoomSession } from "./roomApi";
import { useRoomSession } from "./roomSession";
import type { Lang, RoomInfo } from "./roomSchemas";

export type Room = Pick<
  RoomInfo,
  "name" | "game" | "map" | "capacity" | "visibility"
> & {
  hostId: string;
  myId: string;
  speakLang: Lang;
  listenLang: Lang;
  invite: { url: string; code: string | null } | null;
  participants: { id: string; nickname: string; speakLang: Lang }[];
};

export function useRoom(session: RoomSession): Room | null {
  const { roomId, room, myParticipantId, mySettings, invite, participants } =
    useRoomSession();
  if (
    !room ||
    !mySettings ||
    roomId !== session.roomId ||
    myParticipantId !== session.participantId
  )
    return null;
  return {
    ...room,
    hostId: room.hostParticipantId,
    myId: myParticipantId,
    speakLang: mySettings.speakLang,
    listenLang: mySettings.listenLang,
    invite:
      invite && room.hostParticipantId === myParticipantId
        ? { url: invite.inviteUrl, code: invite.roomCode }
        : null,
    participants: Object.values(participants)
      .sort((a, b) => a.number - b.number)
      .map((p) => ({
        id: p.participantId,
        nickname: p.nickname,
        speakLang: p.speakLang,
      })),
  };
}
