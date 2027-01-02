import { useDisplay } from "../../shared/display/language";
import { useQuery } from "@tanstack/react-query";
import {
  AudioLines,
  ChevronRight,
  Gamepad2,
  MicOff,
  Users,
  Volume2,
} from "lucide-react";
import { Link, useLocation, useSearchParams } from "react-router";
import { useMember } from "../account/account";
import { partyListPath } from "../party/partyNavigation";
import { RoomAvatar } from "../room/RoomAvatar";
import { recruiting, type Channel } from "./serverApi";
import { ParticipantItem } from "../room/ParticipantItem";
import {
  countPublicParties,
  gameName,
  languages,
  type RoomSession,
} from "../room/roomApi";
import { useRoomCall } from "../room/roomCall";
import { useRoomSession } from "../room/roomSession";
import { useSession } from "../room/session";
import { useRoom } from "../room/useRoom";
import "./partySidebar.css";

type Select = { onSelect: () => void };

export function PartySidebar({
  onSelect,
  channels,
}: Select & { channels?: Channel[] }) {
  const { t } = useDisplay();
  const current = useSession((s) => s.current);
  const member = useMember();
  const { pathname } = useLocation();
  const [query] = useSearchParams();
  const active = pathname === "/screens/party-board";
  const count = useQuery({
    queryKey: ["party-count", member?.userId, current?.roomId],
    queryFn: ({ signal }) => countPublicParties(signal),
    enabled: !!member && !channels,
    retry: false,
    refetchInterval: 15000,
    refetchIntervalInBackground: false,
    gcTime: 0,
  });
  return (
    <>
      <Link
        className="sy-item party-browse"
        to={partyListPath({
          serverId: query.get("server_id") ?? undefined,
          channelId: query.get("channel_id") ?? undefined,
        })}
        aria-current={active ? "page" : undefined}
        onClick={onSelect}
      >
        <Gamepad2 className="ic" aria-hidden="true" />
        {t("파티 모집")}
        <span className="party-count">
          {channels
            ? channels.filter(recruiting).length + t("팀")
            : !count.isError && count.data && count.data.total + t("팀")}
          <ChevronRight size={16} aria-hidden="true" />
        </span>
      </Link>
      {current && <CurrentParty session={current} onSelect={onSelect} />}
    </>
  );
}

function PartyLabel({
  name,
  game,
  count,
  capacity,
  icon: Icon = Users,
}: {
  name: string;
  game: string;
  count: number;
  capacity: number | null;
  icon?: typeof Users;
}) {
  const { t: tr } = useDisplay();
  if (capacity === null) return null;
  return (
    <>
      <Icon size={18} className="ic" aria-hidden="true" />
      <span className="t" title={name}>
        {name}
      </span>
      <span className="party-count">
        {count}/{capacity}
      </span>
      <small className="t">{tr(gameName(game))}</small>
      <small className="party-count">
        {count < capacity
          ? tr("빈자리") + " " + (capacity - count)
          : tr("정원 마감")}
      </small>
    </>
  );
}

export function ChannelPeople({ channel }: { channel: Channel }) {
  const { t: tr } = useDisplay();
  const current = useSession((s) => s.current);
  const inThisRoom = !!current && current.roomId === channel.voiceRoom?.roomId;
  const connected = useRoomCall((s) => s.call?.connection === "connected");
  const myNumber = useRoomSession((s) =>
    inThisRoom && s.roomId === current?.roomId && s.myParticipantId
      ? s.participants[s.myParticipantId]?.number
      : undefined,
  );
  const people = channel.voiceRoom?.voiceParticipants.filter(
    (p) => !inThisRoom || p.number !== myNumber,
  );
  if (current && inThisRoom && connected)
    return <CurrentParty session={current} rosterOnly />;
  if (!people?.length) return null;
  return (
    <ul
      className="cr-ui party-voice"
      aria-label={channel.name + " " + tr("음성 참여자")}
    >
      {people.map((p) => (
        <li key={p.number}>
          <RoomAvatar nickname={p.nickname} />
          <span className="t">{p.nickname}</span>
          <small className="party-lang" title={tr(languages[p.speakLang])}>
            {p.speakLang.toUpperCase()}
          </small>
        </li>
      ))}
    </ul>
  );
}
function CurrentParty({
  session,
  onSelect,
  rosterOnly = false,
}: Partial<Select> & { session: RoomSession; rosterOnly?: boolean }) {
  const { t: tr } = useDisplay();
  const room = useRoom(session);
  const ready = useRoomSession(
    (s) =>
      s.connectionState === "connected" &&
      !s.authErrorCode &&
      !s.syncErrorCode &&
      !s.left &&
      !s.leaving,
  );
  const call = useRoomCall((s) => s.call);
  if (!room || !ready || (room.voiceChannel && !rosterOnly)) return null;
  // 방에 남은 채 통화만 나갈 수 있다. 음량이 0이어도 접속한 사람은 표시한다.
  const live = call?.connection === "connected" ? call : null;
  const people = live
    ? room.participants.filter(
        (p) => p.id === room.myId || Object.hasOwn(live.volumes, p.id),
      )
    : [];
  const roster = live && people.length > 0 && (
    <ul className="cr-ui party-voice" aria-label={tr("음성 참여자")}>
      {people.map((p) => {
        const speaking = live.speaking.includes(p.id);
        const self = p.id === room.myId;
        return (
          <ParticipantItem
            key={p.id}
            id={p.id}
            nickname={p.nickname}
            enabled={!self}
            talking={speaking}
          >
            <span className="t" title={p.nickname}>
              {p.nickname}
            </span>
            {self && <small>{tr("나")}</small>}
            {speaking ? (
              <AudioLines size={16} role="img" aria-label={tr("말하는 중")} />
            ) : (
              self &&
              !live.micOn && (
                <MicOff size={14} role="img" aria-label={tr("마이크 꺼짐")} />
              )
            )}
            <small className="party-lang" title={tr(languages[p.speakLang])}>
              {p.speakLang.toUpperCase()}
            </small>
          </ParticipantItem>
        );
      })}
    </ul>
  );
  if (rosterOnly) return roster;
  return (
    <section className="party-sidebar" aria-label={tr("참여 중인 파티")}>
      <h3>
        {tr("참여 중인 파티")}
        {people.length > 0 && (
          <span className="party-voice-count">
            {tr("음성")} {people.length}
            {tr("명")}
          </span>
        )}
      </h3>
      <Link
        className="sy-item party-row party-current"
        to="/rooms/current"
        onClick={onSelect}
      >
        <PartyLabel
          {...room}
          icon={live ? Volume2 : Users}
          count={room.participants.length}
        />
      </Link>
      {roster}
    </section>
  );
}
