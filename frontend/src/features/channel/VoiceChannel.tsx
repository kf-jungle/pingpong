import { useDisplay } from "../../shared/display/language";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useIsMutating } from "@tanstack/react-query";
import { entryKey } from "../room/useRoomEntry";
import { Link, useLocation, useNavigate } from "react-router";
import { AudioLines, MicOff, Volume2, Headphones } from "lucide-react";
import { SwitchParty, type Move } from "../party/Recruitment";
import { VoiceEntry } from "./VoiceEntry";
import { AvailableRoom } from "../room/RoomRecovery";
import { RoomAvatar } from "../room/RoomAvatar";
import { gameName, languages, type VoiceTarget } from "../room/roomApi";
import { joinRoomCall, useRoomCall } from "../room/roomCall";
import { useRoomSession } from "../room/roomSession";
import { useSession } from "../room/session";
import { useRoom } from "../room/useRoom";
import { RecruitAction } from "./RecruitAction";
import type { Channel } from "./serverApi";
import "./voiceChannel.css";

export function VoiceChannel({
  serverId,
  channel,
}: {
  serverId: string;
  channel: Channel;
}) {
  const { t } = useDisplay();
  const location = useLocation();
  const navigate = useNavigate();
  const current = useSession((s) => s.current);
  const room = useRoom(current);
  const ready = useRoomSession(
    (s) =>
      s.connectionState === "connected" &&
      !s.leaving &&
      !s.left &&
      !s.authErrorCode &&
      !s.syncErrorCode,
  );
  const call = useRoomCall((s) => s.call);
  const connecting = useRoomCall((s) => s.connecting);
  const [move, setMove] = useState<Move | null>(null);
  const active = channel.voiceRoom;
  const mine = !!room && room.voiceChannel?.channelId === channel.channelId;
  const host = mine && room.myId === room.hostId;
  const count = mine ? room.participants.length : (channel.participants ?? 0);
  const busy = useIsMutating({ mutationKey: entryKey }) > 0;
  const title = mine
    ? room.voiceChannel?.recruitmentTitle
    : active?.recruitmentTitle;
  const game = mine ? room.voiceChannel?.recruitmentGame : active?.game;
  const connected = mine && call?.connection === "connected";
  const [joining, setJoining] = useState<VoiceTarget | null>(null);
  // 토큰 만료로 세션이 사라져도 이전 클릭으로 다시 입장하지 않는다.
  if (current && joining) setJoining(null);
  const consumed = useRef<string | null>(null);
  const open = useEffectEvent(() => {
    const voice = location.state?.openVoice;
    if (
      !voice ||
      voice.channelId !== channel.channelId ||
      voice.serverId !== serverId ||
      consumed.current === location.key
    )
      return;
    consumed.current = location.key;
    void navigate(location.pathname + location.search, {
      replace: true,
      state: null,
    });
    join(voice);
  });
  useEffect(() => {
    open();
  }, [location.key, channel.channelId, serverId]);
  const participants =
    mine && connected
      ? room.participants
          .filter(
            (p) => p.id === room.myId || Object.hasOwn(call.volumes, p.id),
          )
          .map((p) => ({
            ...p,
            number: p.id,
            self: p.id === room.myId,
            speaking: call.speaking.includes(p.id),
            host: p.id === room.hostId,
          }))
      : (active?.voiceParticipants ?? []).map((p) => ({
          ...p,
          self: false,
          speaking: false,
          host: false,
        }));
  function join(target: VoiceTarget) {
    if (busy || (current && !ready)) return;
    if (mine && current) {
      if (!call) void joinRoomCall(current, room);
      return;
    }
    if (!current) setJoining(target);
    else if (room)
      setMove({
        session: current,
        name: channel.name,
        destination: {
          originKey: location.key,
          partySearch: { game: "", lang: "", serverId },
          voice: { ...target, serverId },
        },
      });
  }
  return (
    <section
      className="recruit voice-channel"
      aria-label={channel.name + " " + t("음성방")}
    >
      <div className="voice-heading">
        <div>
          <h2>
            {title || t("음성 참여자")}
            {title && <small>{t("모집 중")}</small>}
          </h2>
          <p>
            {game && game !== "voice" ? t(gameName(game)) + " · " : ""}
            {count + t("명")}
          </p>
        </div>
        <div className="voice-actions">
          {mine && current ? (
            <>
              <Link className="recruit-mine" to="/rooms/current">
                <Headphones size={16} />
                {t("통화 화면")}
              </Link>
              {!call && ready && (
                <button
                  type="button"
                  disabled={connecting}
                  onClick={() => void joinRoomCall(current, room)}
                >
                  {connecting ? t("연결 중…") : t("통화 연결")}
                </button>
              )}
              {host && ready && (
                <RecruitAction
                  key={current.roomId}
                  room={room}
                  session={current}
                />
              )}
            </>
          ) : (
            <button
              className="recruit-create"
              type="button"
              disabled={busy || (!!current && !ready)}
              onClick={() =>
                join({
                  serverId,
                  channelId: channel.channelId,
                  expectedRoomId: active?.roomId,
                })
              }
            >
              <Volume2 size={17} />
              {busy ? t("연결 중…") : t("음성방 입장")}
            </button>
          )}
        </div>
      </div>
      {!current && location.state?.expiredVoice === channel.channelId && (
        <p role="status" className="voice-hint">
          {t("이전 연결이 만료됐어요. 이 채널에서 다시 입장해 주세요.")}
        </p>
      )}
      {title && (
        <h3>
          {t("음성 참여자")} <span>{participants.length}</span>
        </h3>
      )}
      <ul className="voice-people">
        {participants.map((p) => (
          <li key={p.number}>
            <RoomAvatar nickname={p.nickname} />
            <div>
              <strong>
                {p.nickname}
                {p.self && <small>{t("나")}</small>}
                {p.host && <small>{t("방장")}</small>}
              </strong>
              <span>
                {t(languages[p.speakLang])}
                {p.speaking ? " " + t("· 말하는 중") : ""}
              </span>
            </div>
            {p.speaking ? (
              <AudioLines aria-label={t("말하는 중")} size={20} />
            ) : (
              p.self &&
              !call?.micOn && <MicOff aria-label={t("마이크 꺼짐")} size={17} />
            )}
          </li>
        ))}
      </ul>
      {!participants.length && (
        <p className="voice-hint">{t("현재 통화 중인 사람이 없어요.")}</p>
      )}
      {!current && !joining && <AvailableRoom disabled={busy} />}
      {joining && !current && (
        <VoiceEntry target={joining} close={() => setJoining(null)} />
      )}
      {move && room && current?.roomToken === move.session.roomToken && (
        <SwitchParty room={room} move={move} close={() => setMove(null)} />
      )}
    </section>
  );
}
