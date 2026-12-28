import { RoomAvatar } from "../room/RoomAvatar";
import { languages } from "../onboarding/consent";
import {
  AudioLines,
  ArrowUpRight,
  BookOpen,
  Captions,
  ChevronDown,
  CircleDot,
  Gamepad2,
  Headphones,
  HeadphoneOff,
  Languages,
  MessageSquare,
  Mic,
  MicOff,
  MonitorUp,
  PanelLeft,
  PhoneOff,
  Settings,
  UserPlus,
  Users,
  Volume2,
  X,
} from "lucide-react";
import {
  defaultMix,
  activeGame,
  useRoomPeople,
  setMix,
  update,
  useDemo,
  type ParticipantId,
} from "../../app/store";
import { useScreen } from "../../app/navigation";
import { hidesDemoCall, useRoomCall } from "../room/roomCall";
import { Avatar, Wave } from "../../shared/Avatar";
import { useCallRoom } from "./useCallRoom";

/** 실제 통화 중에는 시연용 마이크를 숨긴다. */
function useDemoCall() {
  const room = useCallRoom();
  return useRoomCall(hidesDemoCall) ? undefined : room;
}
function Keys({ mini = false }: { mini?: boolean }) {
  const { mic, micRequest, listening, translated, sharing } = useDemo();
  const items = [
    {
      label: "마이크",
      key: "F8",
      ctl: "mic",
      on: mic,
      Icon: mic ? Mic : MicOff,
    },
    {
      label: "듣기",
      key: "F10",
      ctl: "listen",
      on: listening,
      Icon: listening ? Headphones : HeadphoneOff,
    },
    {
      label: "통역",
      key: "F9",
      ctl: "translate",
      on: translated,
      Icon: Languages,
    },
    {
      label: "화면 공유",
      key: "F11",
      ctl: "share",
      on: sharing,
      Icon: MonitorUp,
    },
  ];
  return (
    <>
      {items.slice(0, mini ? 1 : 4).map(({ label, key, ctl, on, Icon }) => (
        <button
          key={ctl}
          className="sy-control"
          aria-pressed={on}
          aria-label={label}
          disabled={ctl === "mic" && !!micRequest}
          aria-busy={ctl === "mic" && !!micRequest}
          data-ctl={ctl}
          title={label + (on ? " 끄기" : " 켜기") + " · " + key}
          aria-keyshortcuts={key}
        >
          <Icon className="ic" />
        </button>
      ))}
    </>
  );
}
function Profile() {
  const { status } = useDemo(),
    people = useRoomPeople(),
    server = useDemo(activeGame);
  return (
    <div className="corner-own">
      <button
        className="mst corner-profile"
        data-go="status-menu"
        data-user="me"
        title="내 상태 변경"
      >
        <Avatar id="me" size={36} />
        <span className="identity-copy">
          <b>{people.me[0]}</b>
          <small className="t">{status || server + " 게임 중"}</small>
        </span>
        <ChevronDown className="ic" />
      </button>
      <button className="sy-icon" data-ui="settings" aria-label="설정">
        <Settings className="ic" />
      </button>
    </div>
  );
}
export function CallCorner() {
  const room = useDemoCall();
  return (
    <footer className="corner t-m">
      {room && (
        <>
          <div className="corner-session">
            <button className="corner-room" data-go="party-call">
              <span className={room.members[0]?.speaking ? "speaking" : ""}>
                {room.members[0] && !room.members[0].avatar ? (
                  <RoomAvatar nickname={room.members[0].name} />
                ) : (
                  <Avatar id={room.members[0]?.avatar ?? "me"} />
                )}
              </span>
              <span>
                <b>음성 연결됨</b>
                <small className="t">{room.name}</small>
              </span>
            </button>
            <button
              className="corner-leave"
              aria-label="통화 나가기"
              data-go="call-leave"
            >
              <PhoneOff className="ic" />
            </button>
          </div>
          <div className="corner-keys" role="group" aria-label="통화 제어">
            <Keys />
          </div>
        </>
      )}
      <Profile />
    </footer>
  );
}
export function FoldedControls() {
  const hidden = useRoomCall(hidesDemoCall);
  // 바깥 틀은 화면 배치를 정하므로 남긴다.
  return (
    <div className="sy-dock call-when-folded">
      {!hidden && (
        <>
          <Keys />
          <button
            className="sy-leave"
            data-go="call-leave"
            aria-label="통화 나가기"
          >
            <PhoneOff className="ic" />
          </button>
        </>
      )}
    </div>
  );
}
export function MiniBar() {
  const room = useDemoCall();
  if (!room) return null;
  return (
    <div className="sy-mini">
      <AudioLines className="ic" />
      <b className="t-room">{room.name}</b>
      <Keys mini />
      <button
        className="sy-leave"
        data-go="call-leave"
        aria-label="통화 나가기"
      >
        <PhoneOff className="ic" />
      </button>
      <button
        className="sy-back"
        data-go="party-call"
        aria-label="음성 화면 복귀"
      >
        <ArrowUpRight className="ic" />
      </button>
    </div>
  );
}
export function CallHeader() {
  const room = useCallRoom(),
    screen = useScreen(),
    { record } = useDemo(),
    server = useDemo(activeGame);
  const cc = !screen.startsWith("no-cc"),
    chat = screen === "room-chat" || screen === "no-cc-chat";
  return (
    <header className="sy-head">
      <button
        className="sy-icon sy-open"
        data-ui="fold"
        aria-label="사이드바 열기"
      >
        <PanelLeft className="ic" />
      </button>
      <h1>{room?.name ?? "로비"}</h1>
      <span className="sy-total">
        <Users className="ic" />
        {room?.members.length ?? 0}
      </span>
      <span className="sy-game">
        <Gamepad2 className="ic" />
        {server} 게임 중
      </span>
      <div className="pa-head-tools">
        <button
          className={"sy-icon pp-rec " + (record === "off" ? "idle" : record)}
          data-pp="records"
          aria-label="대화 기록"
          title="대화 기록"
        >
          <CircleDot className="ic" />
          {record === "live"
            ? "기록 중"
            : record === "waiting"
              ? "동의 대기"
              : ""}
        </button>
        <button
          className="sy-icon"
          data-cc=""
          aria-label="자막"
          title="실시간 통역 자막"
          aria-pressed={cc}
        >
          <Captions className="ic" />
        </button>
        <button
          className="sy-icon"
          data-ui="room-chat"
          title="음성방 채팅"
          aria-label="음성방 채팅"
          aria-expanded={chat}
        >
          <MessageSquare className="ic" />
        </button>
        <div className="sy-account">
          <button
            className="sy-invite"
            data-go="party-invite"
            onClick={() => update({ preview: room?.id ?? 4 })}
          >
            <UserPlus className="ic" />
            초대
          </button>
          <button
            className="sy-icon"
            data-ui="terms"
            title="용어집"
            aria-label="용어집"
          >
            <BookOpen className="ic" />
          </button>
        </div>
      </div>
    </header>
  );
}
export function Participants() {
  const mic = useDemo((s) => s.mic);
  const hidden = useRoomCall(hidesDemoCall);
  const room = useCallRoom();
  return (
    <div className="sy-people" role="group" aria-label="통화 참여자">
      {room?.members.map(({ key, id, avatar, name, lang, speaking: say }) => {
        const Item = id ? "button" : "div";
        return (
          <div className="quick-slot quick-guest" data-user={id} key={key}>
            <Item
              className={"sy-person" + (say ? " say" : "")}
              data-person={id}
              data-go={
                id ? (id === "me" ? "status-menu" : "call-member") : undefined
              }
              title={name + " · " + lang}
            >
              {avatar ? (
                <Avatar id={avatar} size={40} />
              ) : (
                <RoomAvatar nickname={name} />
              )}
              <span>
                <b>
                  {name}
                  {id === "me" && <small>나</small>}
                </b>
                <span className="sy-sub">
                  <span>{lang}</span>
                  {id && (say ? "말하는 중" : "듣는 중")}
                </span>
              </span>
              {say ? (
                <Wave />
              ) : id === "me" && hidden ? null : id === "me" && !mic ? (
                <MicOff className="ic" aria-label="음소거" />
              ) : id ? (
                <Mic className="ic" />
              ) : null}
            </Item>
          </div>
        );
      })}
    </div>
  );
}
export function AudioMode({ person }: { person?: ParticipantId }) {
  const { mix, listenLang } = useDemo();
  const fallback = useScreen() === "call-fallback";
  const translated = useDemo((s) => s.translated) && !fallback;
  if (fallback) return null;
  const on = person ? (mix[person]?.translated ?? translated) : translated;
  return (
    <div className="sy-end">
      <div className="sy-sounds">
        <div className="sound-choice" role="group" aria-label="듣기 방식">
          {[false, true].map((value) => (
            <button
              key={String(value)}
              data-track={value ? "translated" : "original"}
              aria-pressed={on === value}
              onClick={() =>
                person
                  ? setMix(person, { translated: value })
                  : update({ translated: value })
              }
            >
              {value ? "번역음" : "원음"}
            </button>
          ))}
        </div>
      </div>
      {!person && (
        <button data-go="set-translate">
          <Languages className="ic" />
          {languages[listenLang]}
          <ChevronDown className="ic" />
        </button>
      )}
    </div>
  );
}
export function MemberMenu() {
  const people = useRoomPeople();
  const { mix, selected, listenLang } = useDemo();
  const { volume, muted } = mix[selected] ?? defaultMix;
  const [name, lang] = people[selected];
  return (
    <aside className="member-card" role="dialog" aria-label="팀원 설정">
      <header>
        <Avatar id={selected} size={36} />
        <b>{name}</b> {lang}
        <button data-dismiss="" aria-label="닫기">
          <X size={18} />
        </button>
      </header>
      <label>
        사용자 음량 <output>{volume}%</output>
        <input
          aria-label="사용자 음량"
          type="range"
          min="0"
          max="200"
          value={volume}
          onChange={(e) => setMix(selected, { volume: e.target.valueAsNumber })}
        />
      </label>
      <button
        aria-pressed={muted}
        onClick={() => setMix(selected, { muted: !muted })}
      >
        <Volume2 size={18} /> {muted ? "소리 켜기" : "소리 끄기"}
      </button>
      {lang === listenLang.toUpperCase() ? (
        <p>같은 언어 · 원음</p>
      ) : (
        <AudioMode person={selected} />
      )}
      <button data-go="profile-card">프로필 보기</button>
      <button data-go="dm">메시지 보내기</button>
      <button data-go="report">신고하기</button>
    </aside>
  );
}
