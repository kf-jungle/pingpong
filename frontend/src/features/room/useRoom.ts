import type { RoomSession } from "./roomApi";
import { useRoomSession } from "./roomSession";
import type { Lang, RoomInfo } from "./roomSchemas";

export type Room = Pick<
  RoomInfo,
  "name" | "game" | "map" | "capacity" | "visibility" | "voiceChannel"
> & {
  hostId: string;
  myId: string;
  speakLang: Lang;
  listenLang: Lang;
  interpretationOn: boolean;
  invite: { url: string; code: string | null } | null;
  participants: {
    id: string;
    nickname: string;
    avatarUrl?: string;
    speakLang: Lang;
  }[];
};

export function useRoom(
  session: Pick<RoomSession, "roomId" | "participantId"> | null,
): Room | null {
  const state = useRoomSession((s) =>
    session &&
    s.roomId === session.roomId &&
    s.myParticipantId === session.participantId
      ? s
      : null,
  );
  if (!state?.room || !state.mySettings || !state.myParticipantId) return null;
  const { room, myParticipantId, mySettings, invite, participants } = state;
  return {
    ...room,
    hostId: room.hostParticipantId,
    myId: myParticipantId,
    speakLang: mySettings.speakLang,
    listenLang: mySettings.listenLang,
    interpretationOn: mySettings.interpretationOn,
    invite:
      invite && room.hostParticipantId === myParticipantId
        ? { url: invite.inviteUrl, code: invite.roomCode }
        : null,
    participants: Object.values(participants)
      .sort((a, b) => a.number - b.number)
      .map((p) => ({
        id: p.participantId,
        nickname: p.nickname,
        ...(p.avatarUrl ? { avatarUrl: p.avatarUrl } : {}),
        speakLang: p.speakLang,
      })),
  };
}
