import { RoomAvatar } from "../room/RoomAvatar";
import { useSession } from "../room/session";
import { Link } from "react-router";
import { useState } from "react";
import {
  AudioLines,
  ChevronDown,
  ChevronUp,
  Clock3,
  Ellipsis,
  MessageCircle,
  MessagesSquare,
  Map,
  Megaphone,
  PanelLeft,
  Plus,
  Radio,
  UserPlus,
  Users,
} from "lucide-react";
import { Avatar, Wave } from "../../shared/Avatar";
import { useGo, useScreen } from "../../app/navigation";
import {
  update,
  useDemo,
  recruiting,
  serverRooms,
  move,
  type Room,
} from "../../app/store";
import { useCallRoom } from "../call/useCallRoom";
import { CallCorner } from "../call/Controls";
import { ServerMenu } from "./ServerMenu";

function More() {
  return (
    <button
      className="quick-more"
      data-quick=""
      aria-haspopup="menu"
      aria-label="더보기"
    >
      <Ellipsis className="ic" />
    </button>
  );
}
function Summary() {
  const rooms = serverRooms(useDemo());
  const teams = rooms.filter(recruiting);
  const [expanded, setExpanded] = useState(false);
  const go = useGo();
  return (
    <section className="party-summary">
      <h3>
        <button className="pa-board-link" data-go="party-board">
          파티 모집
        </button>
        <span aria-live="polite">{teams.length}팀</span>
        <button className="ib" data-go="party-confirm" aria-label="파티 만들기">
          <Plus className="ic" />
        </button>
      </h3>
      <ul>
        {teams.slice(0, expanded ? undefined : 2).map((r) => (
          <li key={r.id}>
            <div className="quick-slot" data-listing={r.id}>
              <button
                className="party-brief"
                data-go="party-board"
                onClick={() => update({ preview: r.id })}
              >
                <span className="party-symbol">
                  <Users className="ic" />
                </span>
                <b className="t">{r.title}</b>
                <span className="party-size">
                  {r.members.length}/{r.capacity}
                </span>
                <span className="party-room t">{r.name}</span>
                <span className="party-free">
                  빈자리 {r.capacity - r.members.length}
                </span>
              </button>
              <More />
              <button
                className="pa-side-extra pa-join"
                onClick={() => go(move(r.id))}
              >
                합류
              </button>
            </div>
          </li>
        ))}
      </ul>
      {teams.length > 2 && (
        <button
          className="expand-list"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? (
            <>
              접기 <ChevronUp size={16} />
            </>
          ) : (
            <>
              {teams.length - 2}개 더보기 <ChevronDown size={16} />
            </>
          )}
        </button>
      )}
    </section>
  );
}
function VoiceRoom({ room }: { room: Room }) {
  const r = useCallRoom(room);
  const { current, cc } = useDemo();
  const joined = current === r.id;
  const screen = useScreen();
  const Icon = r.stage ? Radio : r.temporary ? Clock3 : AudioLines;
  const go = useGo();
  function enter() {
    update({ preview: r.id });
    go(
      r.stage
        ? "channel-stage"
        : joined
          ? cc
            ? "party-call"
            : "no-cc"
          : "channel-voice",
    );
  }
  return (
    <section className="rev-room" data-room-id={r.id}>
      <div className="quick-slot pa-room-slot">
        <button
          className={
            "sy-item sy-room" +
            (joined ? " joined" : "") +
            (joined &&
            ["party-call", "room-chat", "no-cc", "no-cc-chat"].includes(screen)
              ? " chosen"
              : "")
          }
          onClick={enter}
        >
          <Icon className="ic" />
          <span>{r.name}</span>
          {r.stage ? (
            <small className="stage-kind">스테이지</small>
          ) : r.temporary ? (
            <small className="pa-temp">임시</small>
          ) : recruiting(room) ? (
            <small>모집 중</small>
          ) : null}
          <span className="sy-num">
            {r.members.length}/{r.capacity}
          </span>
        </button>
        <More />
        <button
          className="pa-side-extra sy-icon"
          data-go="party-invite"
          onClick={() => update({ preview: r.id })}
          aria-label={r.name + " 초대"}
        >
          <UserPlus className="ic" />
        </button>
      </div>
      {r.members.map(({ key, id, avatar, name, lang, speaking }) => {
        const Item = id ? "button" : "div";
        return (
          <div key={key} className="quick-slot" data-user={id}>
            <Item
              className={"rev-presence" + (speaking ? " speaking" : "")}
              title={
                id &&
                [name, lang, speaking ? "말하는 중" : "듣는 중"].join(" · ")
              }
              data-person={id}
              data-go={
                id ? (id === "me" ? "status-menu" : "call-member") : undefined
              }
            >
              {avatar ? <Avatar id={avatar} /> : <RoomAvatar nickname={name} />}
              <span>{name}</span>
              {speaking && <Wave />}
              <small>{lang}</small>
            </Item>
            {id && <More />}
          </div>
        );
      })}
    </section>
  );
}
export function ServerSidebar() {
  const inRoom = useSession((s) => !!s.current);
  const s = useDemo(),
    screen = useScreen();
  const show = s.menu || screen === "server-menu";
  return (
    <aside className="sy-side">
      <div className="sy-server">
        <button data-ui="servers" aria-expanded={show}>
          <img className="sy-mark" src="/pingpong.svg" alt="PingPong" />
          <b className="t">{s.server}</b>
          <ChevronDown className="ic" />
        </button>
        <button className="sy-icon" data-ui="fold" aria-label="사이드바 접기">
          <PanelLeft className="ic" />
        </button>
      </div>
      {show && <ServerMenu />}
      <nav className="sy-tree rev-nav" aria-label="서버 채널">
        <section aria-label="일회성 파티">
          <h3>일회성 파티</h3>
          <div className="room-links">
            {inRoom ? (
              <Link to="/rooms/current">참여 중인 파티로 돌아가기</Link>
            ) : (
              <Link to="/rooms/new" state={{ guest: true }}>
                게스트로 방 만들기
              </Link>
            )}
            <Link to="/screens/code">코드로 입장</Link>
          </div>
        </section>
        <Summary />
        <h3>
          음성 채널
          <button
            className="ib"
            data-go="channel-create"
            aria-label="음성 채널 추가"
          >
            <Plus className="ic" />
          </button>
        </h3>
        {serverRooms(s).map((room) => (
          <VoiceRoom room={room} key={room.id} />
        ))}
        <h3 data-cat="0">
          채팅 채널
          <button className="ib" data-go="text-new" aria-label="채팅 채널 추가">
            <Plus className="ic" />
          </button>
        </h3>
        {s.channels.map((name, i) => {
          const Icon = i ? MessagesSquare : MessageCircle;
          return (
            <div className="quick-slot" key={name} data-channel={name}>
              <button
                className={
                  "sy-item" +
                  (s.channel === name &&
                  ["channel-text", "chat-casual", "thread"].includes(screen)
                    ? " chosen"
                    : "")
                }
                onClick={() => update({ channel: name })}
                data-go={i === 1 ? "chat-casual" : "channel-text"}
              >
                <Icon className="ic" />
                <span>{name}</span>
                {i === 1 && s.channel !== name && (
                  <span className="sy-num">2</span>
                )}
              </button>
              <More />
            </div>
          );
        })}
        <h3>정보</h3>
        <button className="sy-item" data-go="channel-notice">
          <Megaphone className="ic" />
          공지
        </button>
        <button className="sy-item" data-go="channel-forum">
          <Map className="ic" />
          맵별 공략
        </button>
      </nav>
      <CallCorner />
    </aside>
  );
}
