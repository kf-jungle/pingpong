import { useDisplay } from "../../shared/display/language";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import {
  Check,
  ChevronDown,
  Gamepad2,
  Plus,
  RotateCw,
  Volume2,
} from "lucide-react";
import { RecruitAction } from "../channel/RecruitAction";
import {
  useServer,
  readServer,
  recruiting,
  channelPath,
  type Channel,
  type OpenServer,
} from "../channel/serverApi";
import { RoomAvatar } from "../room/RoomAvatar";
import { RoomDialog } from "../room/RoomDialog";
import {
  gameName,
  games,
  languages,
  mapName,
  previewInvite,
  roomError,
  type Preview,
  type RoomSession,
} from "../room/roomApi";
import { useRoomCall } from "../room/roomCall";
import { inviteCodeFromPath, roomCode, type Lang } from "../room/roomSchemas";
import { leaveRoomSession, useRoomSession } from "../room/roomSession";
import { useSession } from "../room/session";
import { useRoom, type Room } from "../room/useRoom";
import { covers } from "./gameCovers";
import { openPartyEntry, type PartyDestination } from "./partyNavigation";
import { usePublicParties } from "./usePublicParties";
import "./recruitment.css";

function Filter({
  label,
  all,
  options,
  value,
  change,
}: {
  label: string;
  all: string;
  options: Record<string, string>;
  value: string;
  change: (key: string) => void;
}) {
  const { t } = useDisplay();
  const section = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    function outside(event: PointerEvent) {
      const el = section.current;
      if (
        el?.open &&
        event.target instanceof Node &&
        !el.contains(event.target)
      )
        el.open = false;
    }
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, []);
  function close() {
    const details = section.current;
    if (!details) return;
    details.open = false;
    details.querySelector("summary")?.focus();
  }
  return (
    <details
      className="recruit-filter"
      ref={section}
      onBlur={(event) => {
        if (
          event.relatedTarget &&
          !event.currentTarget.contains(event.relatedTarget)
        )
          event.currentTarget.open = false;
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") close();
      }}
    >
      <summary aria-label={t(label) + " · " + (options[value] ?? t(all))}>
        <span>{options[value] ?? t(all)}</span>
        <ChevronDown size={15} />
      </summary>
      <div role="group" aria-label={t(label)}>
        {Object.entries({ "": all, ...options }).map(([k, name]) => (
          <button
            type="button"
            key={k}
            aria-pressed={k === value}
            onClick={() => {
              change(k);
              close();
            }}
          >
            {name}
            {k === value && <Check size={15} />}
          </button>
        ))}
      </div>
    </details>
  );
}

type Voice = { nickname: string; speakLang: Lang; number: string | number };
function PartyRow({
  party,
  voices,
  join,
  channel,
}: {
  channel?: { name: string; path: string };
  party: Omit<Preview, "capacity"> & { capacity: number | null };
  voices?: Voice[];
  join?: () => void;
}) {
  const { t } = useDisplay();
  const { name, game, map, capacity, participants, langs } = party;
  return (
    <li className="recruit-row">
      <div className="recruit-title">
        {Object.hasOwn(covers, game) ? (
          <svg
            className="recruit-art"
            viewBox="0 0 480 270"
            preserveAspectRatio="xMidYMid slice"
            aria-hidden="true"
          >
            <use
              href={"/game-icons.svg#art-" + covers[game as keyof typeof games]}
            />
          </svg>
        ) : (
          <Gamepad2 className="recruit-art" aria-hidden="true" />
        )}
        <div>
          <strong>{name}</strong>
          <small>
            {[
              channel?.name,
              gameName(game),
              map && mapName(game, map),
              langs.map((lang) => lang.toUpperCase()).join(" · "),
            ]
              .filter(Boolean)
              .join(" · ")}
          </small>
        </div>
      </div>
      {voices?.length ? (
        <ul
          className="recruit-voices"
          aria-label={name + " " + t("음성 참여자")}
        >
          {voices.map((person) => (
            <li key={person.number} title={t(languages[person.speakLang])}>
              <RoomAvatar nickname={person.nickname} />
              <span>{person.nickname}</span>
              <small>{person.speakLang.toUpperCase()}</small>
            </li>
          ))}
        </ul>
      ) : (
        <small className="recruit-quiet">
          {voices ? t("음성 참여자 없음") : t("음성 정보 없음")}
        </small>
      )}
      <span className="recruit-size">
        {capacity === null ? (
          participants + t("명")
        ) : (
          <>
            {participants}/{capacity}
            <small>
              {participants === capacity
                ? t("정원 마감")
                : t("빈자리") + " " + (capacity - participants) + t("명")}
            </small>
          </>
        )}
      </span>
      {join ? (
        <button
          className="recruit-join"
          type="button"
          aria-label={name + " " + t("참여하기")}
          onClick={join}
        >
          {t("참여하기")}
        </button>
      ) : (
        <Link
          to={channel?.path ?? "/rooms/current"}
          className="recruit-mine"
          aria-label={name + " " + t("참여 중, 방으로 돌아가기")}
        >
          <Check size={16} />
          {t("참여 중")}
        </Link>
      )}
    </li>
  );
}

function MyParty({ room }: { room: Room }) {
  const call = useRoomCall((s) => s.call);
  const voices =
    call?.connection === "connected"
      ? room.participants
          .filter(
            (p) => p.id === room.myId || Object.hasOwn(call.volumes, p.id),
          )
          .map((p) => ({ ...p, number: p.id }))
      : undefined;
  return (
    <PartyRow
      party={{
        ...room,
        participants: room.participants.length,
        langs: [...new Set(room.participants.map((p) => p.speakLang))],
      }}
      voices={voices}
    />
  );
}

export type Move = {
  destination: PartyDestination;
  name?: string;
  session: RoomSession;
};
export function SwitchParty({
  room,
  move,
  close,
}: {
  room: Room;
  move: Move;
  close: () => void;
}) {
  const { t } = useDisplay();
  const { session, destination, name } = move;
  const leaving = useRoomSession((s) => s.leaving);
  const inCall = useRoomCall((s) => !!s.call);
  const leaveError = useRoomSession((s) => s.leaveError);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState("");
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  async function confirm() {
    if (checking || leaving) return;
    setError("");
    setChecking(true);
    const controller = new AbortController();
    request.current = controller;
    try {
      const targetVoice = destination.voice;
      if (targetVoice) {
        const server = await readServer(
          targetVoice.serverId,
          controller.signal,
        );
        const channel = server.channels.find(
          (c) => c.channelId === targetVoice.channelId && c.type === "voice",
        );
        // 방을 나가기 전에 해당 회원의 재입장 가능 여부를 최신 서버 응답에서 확인한다.
        if (channel?.voiceRoom?.reentryDenied === true) {
          setError("방장이 내보낸 음성방이에요. 현재 방에 그대로 있어요.");
          return;
        }
        if (
          !server.voiceRoomsEnabled ||
          !channel ||
          (channel.voiceRoom && channel.voiceRoom.reentryDenied !== false) ||
          channel.voiceRoom?.roomId !== targetVoice.expectedRoomId ||
          (targetVoice.fromRecruitment && !recruiting(channel)) ||
          (channel.voiceRoom?.capacity != null &&
            (channel.participants ?? 0) >= channel.voiceRoom.capacity)
        ) {
          setError("입장할 수 없는 음성방이에요. 현재 방에 그대로 있어요.");
          return;
        }
      }
      if (destination.code) {
        const target = await previewInvite(destination.code, controller.signal);
        if (target.participants >= target.capacity) {
          setError("방이 가득 찼어요. 현재 파티에 그대로 있어요.");
          return;
        }
      }
      if (
        controller.signal.aborted ||
        useSession.getState().current?.roomToken !== session.roomToken
      )
        return;
      await leaveRoomSession(session, destination);
    } catch (e) {
      if (!controller.signal.aborted) setError(roomError(e));
    } finally {
      if (!controller.signal.aborted) setChecking(false);
    }
  }
  return (
    <RoomDialog
      title={
        room.voiceChannel
          ? t("현재 음성방에서 나갈까요?")
          : t("현재 파티에서 나갈까요?")
      }
      close={() => {
        request.current?.abort();
        close();
      }}
    >
      <p>
        ‘{room.name}
        {t("’에서")}{" "}
        {inCall ? t("나가면 통화가 종료돼요.") + " " : t("나와") + " "}
        {name
          ? "‘" +
            name +
            (destination.voice
              ? t("’에 연결해요.")
              : t("’ 입장 화면으로 이동해요."))
          : t("새 파티 만들기로 이동해요.")}
      </p>
      {room.myId === room.hostId && (
        <p>
          {room.participants.length === 1
            ? t("마지막 참여자가 나가면 방이 닫혀요.")
            : t("다른 참여자에게 방장이 넘어가요.")}
        </p>
      )}
      {(error || leaveError) && (
        <p role="alert">{t(error || leaveError || "")}</p>
      )}
      <footer className="cr-actions">
        <button type="button" onClick={close} disabled={leaving}>
          {t("취소")}
        </button>
        <button
          type="button"
          className="cr-primary"
          onClick={() => void confirm()}
          disabled={checking || leaving}
        >
          {leaving
            ? t("나가는 중…")
            : checking
              ? t("확인 중…")
              : t("나가고 계속하기")}
        </button>
      </footer>
    </RoomDialog>
  );
}

export function Recruitment({ server }: { server: OpenServer }) {
  return server.channels ? (
    <ChannelRecruitment serverId={server.serverId} channels={server.channels} />
  ) : (
    <PublicRecruitment server={server} />
  );
}
function PublicRecruitment({ server }: { server: OpenServer }) {
  const { t } = useDisplay();
  const { key, state } = useLocation();
  const navigate = useNavigate();
  const filters = state?.partySearch;
  const [game, setGame] = useState<string>(() =>
    typeof filters?.game === "string" && Object.hasOwn(games, filters.game)
      ? filters.game
      : "",
  );
  const [lang, setLang] = useState<string>(() =>
    typeof filters?.lang === "string" && Object.hasOwn(languages, filters.lang)
      ? filters.lang
      : "",
  );
  const [notice, setNotice] = useState(
    state?.partyError === "ROOM_FULL"
      ? "방이 가득 찼어요. 다른 파티를 선택해 주세요."
      : state?.partyError
        ? "초대가 만료됐어요. 다른 파티를 선택해 주세요."
        : "",
  );
  const { query, login } = usePublicParties(game, lang, "board");
  const current = useSession((s) => s.current);
  const ready = useRoomSession(
    (s) =>
      s.connectionState === "connected" &&
      !s.syncErrorCode &&
      !s.authErrorCode &&
      !s.left,
  );
  const room = useRoom(ready ? current : null);
  const [move, setMove] = useState<Move | null>(null);
  // 구버전 서버에서도 고정 초대 링크가 일치하는 내 방을 중복해서 보여 주지 않는다.
  const mine = room?.invite
    ? inviteCodeFromPath(new URL(room.invite.url).pathname)
    : roomCode.safeParse(current?.entryCode).success
      ? null
      : current?.entryCode;
  const rows =
    query.data?.pages
      .flatMap((p) => p.items)
      .filter((p) => p.inviteCode !== mine) ?? [];
  const showCurrent =
    room?.visibility === "public" &&
    (!game || room.game === game) &&
    (!lang || room.participants.some((p) => p.speakLang === lang));
  function open(code?: string, name?: string) {
    const destination = {
      originKey: key,
      partySearch: {
        game,
        lang,
        serverId: server.serverId,
        channelId: server.channel?.channelId,
      },
      code,
    };
    if (!current) openPartyEntry(navigate, destination);
    else if (room) setMove({ destination, name, session: current });
    else setNotice("현재 파티에 다시 연결한 후 시도해 주세요.");
  }
  return (
    <section className="recruit" aria-label={t("전체 공개 파티")}>
      <div className="recruit-tools">
        <Filter
          label={t("게임 필터")}
          all="모든 게임"
          value={game}
          options={games}
          change={(v) => {
            setGame(v);
            setNotice("");
          }}
        />
        <Filter
          label={t("말하기 언어 필터")}
          all="모든 언어"
          value={lang}
          options={languages}
          change={(v) => {
            setLang(v);
            setNotice("");
          }}
        />
        <button
          className="recruit-refresh"
          title={t("새로고침")}
          aria-label={t("공개 파티 새로고침")}
          type="button"
          disabled={query.isFetching}
          onClick={() => {
            setNotice("");
            void query.refetch();
          }}
        >
          <RotateCw size={17} />
        </button>
        <button className="recruit-create" type="button" onClick={() => open()}>
          <Plus size={17} />
          {t("파티 만들기")}
        </button>
      </div>
      {notice && <p role="alert">{t(notice)}</p>}
      <div className="recruit-columns" aria-hidden="true">
        <span>{t("전체 공개 파티")}</span>
        <span>
          <Volume2 size={15} />
          {t("음성 참여자")}
        </span>
        <span>{t("인원")}</span>
      </div>
      <ul className="recruit-list">
        {room && showCurrent && <MyParty room={room} />}
        {!login &&
          (!query.isError || query.isFetchNextPageError) &&
          rows.map((p) => (
            <PartyRow
              key={p.inviteCode}
              party={p}
              voices={p.voiceParticipants}
              join={() => open(p.inviteCode, p.name)}
            />
          ))}
      </ul>
      {login ? (
        <p role="status">
          <Link to="/screens/login">{t("로그인 후 다시 시도해 주세요.")}</Link>
        </p>
      ) : query.isError ? (
        <p role="status">
          {t("모집 목록을 불러오지 못했어요.")}{" "}
          <button
            type="button"
            onClick={() =>
              void (query.isFetchNextPageError
                ? query.fetchNextPage()
                : query.refetch())
            }
          >
            {t("다시 시도")}
          </button>
        </p>
      ) : query.isPending ? (
        <p role="status">{t("모집 중인 파티를 찾고 있어요.")}</p>
      ) : !rows.length && !query.hasNextPage ? (
        <p role="status">
          {game || lang
            ? t("조건에 맞는 파티가 없어요.")
            : t("모집 중인 공개 파티가 없어요.")}
        </p>
      ) : (
        query.hasNextPage && (
          <button
            type="button"
            className="recruit-more"
            disabled={query.isFetching}
            onClick={() => void query.fetchNextPage()}
          >
            {t("더 보기")}
          </button>
        )
      )}
      {move && room && current?.roomToken === move.session.roomToken && (
        <SwitchParty room={room} move={move} close={() => setMove(null)} />
      )}
    </section>
  );
}

function ChannelRecruitment({
  serverId,
  channels,
}: {
  serverId: string;
  channels: Channel[];
}) {
  const { t } = useDisplay();
  const [game, setGame] = useState("");
  const [lang, setLang] = useState("");
  const [choose, setChoose] = useState(false);
  const [move, setMove] = useState<Move | null>(null);
  const { key } = useLocation();
  const navigate = useNavigate();
  const current = useSession((s) => s.current);
  const room = useRoom(current);
  const { refetch } = useServer(serverId);
  const voice = channels.filter((c) => c.type === "voice");
  const list = voice.filter(
    (c) =>
      recruiting(c) &&
      (!game || c.voiceRoom?.game === game) &&
      (!lang || c.langs?.some((l) => l === lang)),
  );
  const host =
    room?.voiceChannel?.serverId === serverId && room.hostId === room.myId;
  function open(channel: Channel) {
    const destination = {
      originKey: key,
      partySearch: { game, lang, serverId },
      voice: {
        channelId: channel.channelId,
        serverId,
        expectedRoomId: channel.voiceRoom?.roomId,
        fromRecruitment: true,
      },
    };
    if (current) setMove({ session: current, destination, name: channel.name });
    else openPartyEntry(navigate, destination);
  }
  return (
    <section className="recruit" aria-label={t("서버 파티 모집")}>
      <div className="recruit-tools">
        <Filter
          label={t("게임 필터")}
          all="모든 게임"
          value={game}
          options={games}
          change={setGame}
        />
        <Filter
          label={t("말하기 언어 필터")}
          all="모든 언어"
          value={lang}
          options={languages}
          change={setLang}
        />
        <button
          className="recruit-refresh"
          aria-label={t("모집 목록 새로고침")}
          title={t("새로고침")}
          type="button"
          onClick={() => void refetch()}
        >
          <RotateCw size={17} />
        </button>
        {host && current ? (
          <RecruitAction key={current.roomId} room={room} session={current} />
        ) : (
          voice.length > 0 && (
            <button
              className="recruit-create"
              type="button"
              onClick={() => setChoose(true)}
            >
              <Volume2 size={16} />
              {t("음성방 선택")}
            </button>
          )
        )}
      </div>
      <div className="recruit-columns" aria-hidden="true">
        <span>
          {t("모집 중인 파티 ·")} {list.length}
          {t("팀")}
        </span>
        <span>
          <Volume2 size={15} />
          {t("음성 참여자")}
        </span>
        <span>{t("인원")}</span>
      </div>
      <ul className="recruit-list">
        {list.map((c) => {
          const active = c.voiceRoom;
          if (!active?.recruitmentTitle) return null;
          return (
            <PartyRow
              key={active.roomId}
              channel={{ name: c.name, path: channelPath(serverId, c) }}
              party={{
                game: active.game,
                map: null,
                langs: c.langs ?? [],
                participants: c.participants ?? 0,
                capacity: active.capacity,
                name: active.recruitmentTitle,
              }}
              voices={active.voiceParticipants}
              join={
                active.roomId === current?.roomId ? undefined : () => open(c)
              }
            />
          );
        })}
      </ul>
      {!list.length && (
        <p role="status">
          {game || lang
            ? t("조건에 맞는 파티가 없어요.")
            : !voice.length
              ? t("이 서버에 아직 음성방이 없어요.")
              : t("모집 중인 파티가 없어요. 음성방에서 모집을 시작해 보세요.")}
        </p>
      )}
      {choose && (
        <RoomDialog title={t("음성방 선택")} close={() => setChoose(false)}>
          <p>
            {t(
              "음성방에 먼저 입장한 사람이 방장이 되어 파티를 모집할 수 있어요.",
            )}
          </p>
          <div className="voice-picker">
            {voice.map((c) => (
              <Link
                key={c.channelId}
                to={channelPath(serverId, c)}
                state={{
                  openVoice: {
                    serverId,
                    channelId: c.channelId,
                    expectedRoomId: c.voiceRoom?.roomId,
                  },
                }}
              >
                <Volume2 size={17} />
                <span>{c.name}</span>
                <small>
                  {c.voiceRoom ? c.participants + t("명") : t("비어 있음")}
                </small>
              </Link>
            ))}
          </div>
        </RoomDialog>
      )}
      {move && room && current?.roomToken === move.session.roomToken && (
        <SwitchParty room={room} move={move} close={() => setMove(null)} />
      )}
    </section>
  );
}
