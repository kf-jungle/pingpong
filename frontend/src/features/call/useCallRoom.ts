import {
  useDemo,
  useRoomPeople,
  type Room,
  type ParticipantId,
} from "../../app/store";
import { useRoom } from "../room/useRoom";
import { roomAvatarId } from "../room/roomAvatar";

type Member = {
  key: string;
  id?: ParticipantId;
  avatar: ParticipantId;
  name: string;
  lang: string;
  speaking: boolean;
};
type CallRoom = Omit<Room, "members"> & { members: Member[] };

export function useCallRoom(channel: Room): CallRoom;
export function useCallRoom(): CallRoom | undefined;
export function useCallRoom(channel?: Room): CallRoom | undefined {
  const current = useDemo((s) => s.current);
  const room = useDemo((s) => channel ?? s.rooms.find((r) => r.id === current));
  const invite = useDemo((s) => s.invitedCall);
  const joined = room?.id === current;
  const live = useRoom(joined ? invite : null);
  const people = useRoomPeople();
  if (!room) return;
  if (live) {
    return {
      ...room,
      name: live.name,
      capacity: live.capacity,
      members: live.participants.map((p) => ({
        key: p.id,
        // 실제 참여자에게 시연용 사용자 메뉴나 발화 표시를 연결하지 않는다.
        id: p.id === live.myId ? "me" : undefined,
        avatar: roomAvatarId(live.hostId, p.id),
        name: p.nickname,
        lang: p.speakLang.toUpperCase(),
        speaking: false,
      })),
    };
  }
  return {
    ...room,
    members: room.members.map((id, index) => ({
      key: id,
      id,
      avatar: id,
      name: people[id][0],
      lang: people[id][1],
      speaking: joined && index === 0 && id !== "me",
    })),
  };
}
