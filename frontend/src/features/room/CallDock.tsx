import { useId, useState, type ReactNode } from "react";
import {
  AudioLines,
  BookOpen,
  ChevronDown,
  Headphones,
  HeadphoneOff,
  Languages,
  Mic,
  MicOff,
  MonitorUp,
  Rss,
  Settings,
  Speech,
} from "lucide-react";
import { Link } from "react-router";
import { LogoutButton } from "../account/LogoutButton";
import { useMember } from "../account/account";
import { TalkKeyHint } from "../call/TalkKeyHint";
import { RoomAvatar } from "./RoomAvatar";
import { RoomDialog } from "./RoomDialog";
import { gameName, languages } from "./roomApi";
import {
  setRoomInterpretationVolume,
  setRoomOriginalVolume,
  useRoomCall,
} from "./roomCall";
import type { CallView, DemoState } from "./RoomCallDemo";
import type { Room } from "./useRoom";

export function VolumeSlider({
  label,
  volume,
  max,
  onChange,
}: {
  label: string;
  volume: number;
  max: number;
  onChange: (volume: number) => void;
}) {
  const id = useId();
  return (
    <div className="cr-volume">
      <label htmlFor={id}>{label}</label>
      <input
        type="range"
        min={0}
        max={max}
        step={5}
        value={volume}
        id={id}
        aria-valuetext={volume + "%"}
        onChange={(event) => onChange(event.currentTarget.valueAsNumber)}
      />
      <output htmlFor={id}>{volume}%</output>
    </div>
  );
}

export function InterpretationVolume() {
  return (
    <VolumeSlider
      label="통역 음량"
      volume={useRoomCall((s) => s.interpretationVolume)}
      max={200}
      onChange={setRoomInterpretationVolume}
    />
  );
}

/** 통역해서 듣는 언어마다 원음을 얼마나 함께 들을지 정한다. */
function OriginalVolumes({ room }: { room: Room }) {
  const volumes = useRoomCall((s) => s.originalVolumes);
  const langs = new Set(
    room.participants
      .filter((p) => p.id !== room.myId && p.speakLang !== room.listenLang)
      .map((p) => p.speakLang),
  );
  return [...langs].map((lang) => (
    <VolumeSlider
      key={lang}
      label={languages[lang] + " 원음 함께 듣기"}
      volume={volumes[lang] ?? 0}
      max={100}
      onChange={(volume) => setRoomOriginalVolume(lang, volume)}
    />
  ));
}

function DockMenu({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div
      id={id}
      className="cr-dock-menu"
      popover="auto"
      role="group"
      aria-label={title}
      onToggle={(event) => setOpen(event.newState === "open")}
    >
      {open && (
        <>
          <b>{title}</b>
          {children}
        </>
      )}
    </div>
  );
}

export function CallDock({
  sidebar = false,
  room,
  call,
  change,
  exit,
  showConnection,
  connected,
  memberCount,
  openGlossary,
  openVoice,
  online,
  openSettings,
  restoreSound,
  sharing,
  shareBlocked,
  toggleShare,
}: {
  sidebar?: boolean;
  call: CallView;
  change: (update: Partial<DemoState>) => void;
  connected: boolean;
  memberCount: number;
  openGlossary?: () => void;
  openVoice?: () => void;
  room: Room;
  exit: ReactNode;
  showConnection: boolean;
  online: boolean;
  openSettings?: () => void;
  restoreSound?: () => void;
  sharing: boolean;
  /** 화면 공유를 시작할 수 없는 이유 */
  shareBlocked: string;
  toggleShare: () => void;
}) {
  const me = room.participants.find((p) => p.id === room.myId);
  const speaker = room.participants.find((p) => p.id === call.speaking[0]);
  const member = useMember();
  const roleLabel = (member ? "" : "게스트 · ") + gameName(room.game);
  const [profileOpen, setProfileOpen] = useState(false);
  const info = useId();
  const input = useId();
  const output = useId();
  const micHint = call.mic ? "마이크 끄기" : "마이크 켜기";
  const toggleMic = () => change({ mic: !call.mic });
  const listenHint = restoreSound
    ? "브라우저가 차단한 소리 켜기"
    : call.listen
      ? "듣기 끄기"
      : "듣기 켜기";
  const toggleTranslate = () => change({ translate: !call.translate });
  const tools = showConnection && call.live;
  const status = (
    <>
      <b aria-live="polite">{call.status}</b>
      <small title={room.name}>{room.name}</small>
    </>
  );
  return (
    <section
      className="cr-dock"
      aria-label="통화 제어"
      data-connected={connected}
    >
      {showConnection && (
        <div className="cr-actions cr-connection">
          {speaker ? (
            <RoomAvatar nickname={speaker.nickname} />
          ) : (
            <span className="cr-signal">
              <Rss size={18} aria-hidden="true" />
            </span>
          )}
          {sidebar ? (
            <Link
              className="cr-status"
              to="/rooms/current"
              title="방으로 돌아가기"
            >
              {status}
              <span className="sr-only">방으로 돌아가기</span>
            </Link>
          ) : (
            <div className="cr-status">{status}</div>
          )}
          {tools && (
            <button
              type="button"
              aria-label="음성 연결 정보"
              title="음성 연결 정보"
              popoverTarget={info}
            >
              <AudioLines size={19} aria-hidden="true" />
            </button>
          )}
          {exit}
        </div>
      )}
      {tools && (
        <>
          <DockMenu id={info} title="음성 연결 정보">
            <span>
              {call.status} · {room.name}
            </span>
            {connected && <span>통화 중 {memberCount}명</span>}
            <span>
              {speaker
                ? speaker.nickname + "님이 말하는 중"
                : call.mic
                  ? "마이크 켜짐"
                  : "마이크 꺼짐"}
            </span>
          </DockMenu>
          <div className="cr-controls" role="group" aria-label="통화 도구">
            <button
              type="button"
              aria-label="통역"
              title={call.translate ? "통역 끄기" : "통역 켜기"}
              aria-pressed={call.translate}
              onClick={toggleTranslate}
            >
              <Languages size={19} aria-hidden="true">
                {!call.translate && (
                  <>
                    <path
                      d="M2 2 22 22"
                      stroke="var(--control-bg)"
                      strokeWidth={5}
                    />
                    <path d="M2 2 22 22" />
                  </>
                )}
              </Languages>
            </button>
            <button
              type="button"
              disabled={!sharing && !!shareBlocked}
              aria-label="화면 공유"
              title={sharing ? "화면 공유 끝내기" : shareBlocked || "화면 공유"}
              aria-pressed={sharing}
              onClick={toggleShare}
            >
              <MonitorUp size={19} aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label="용어집 열기"
              title="방 용어집"
              disabled={!openGlossary}
              aria-haspopup="dialog"
              onClick={openGlossary}
            >
              <BookOpen size={18} aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label="목소리 설정 열기"
              title={
                openVoice ? "내 목소리" : "목소리 설정을 사용할 수 없어요."
              }
              disabled={!openVoice}
              aria-haspopup="dialog"
              onClick={openVoice}
            >
              <Speech size={19} aria-hidden="true" />
            </button>
          </div>
        </>
      )}
      {tools && !call.demo && <TalkKeyHint micOn={call.mic} />}
      {me && (
        <div className="cr-profile">
          <button
            type="button"
            className="cr-profile-info"
            aria-label="내 프로필"
            title="내 프로필"
            aria-haspopup="dialog"
            aria-expanded={profileOpen}
            onClick={() => setProfileOpen(true)}
          >
            <span className="cr-presence" data-online={online}>
              <RoomAvatar nickname={me.nickname} />
            </span>
            <span>
              <b>{me.nickname}</b>
              <small title={roleLabel}>
                {tools ? (online ? "온라인" : "연결 확인 중") : roleLabel}
              </small>
            </span>
          </button>
          {tools && (
            <>
              <div className="cr-split">
                <button
                  type="button"
                  aria-label="마이크"
                  title={micHint}
                  aria-pressed={call.mic}
                  onClick={toggleMic}
                >
                  {call.mic ? (
                    <Mic size={18} aria-hidden="true" />
                  ) : (
                    <MicOff size={18} aria-hidden="true" />
                  )}
                </button>
                <button
                  type="button"
                  aria-label="입력 옵션"
                  title="입력 옵션"
                  popoverTarget={input}
                >
                  <ChevronDown size={13} aria-hidden="true" />
                </button>
              </div>
              <DockMenu id={input} title="입력 옵션">
                <span>말하기 · {languages[room.speakLang]}</span>
                <button type="button" onClick={toggleMic}>
                  {micHint}
                </button>
              </DockMenu>
              <div className="cr-split">
                <button
                  type="button"
                  aria-label="듣기"
                  title={listenHint}
                  onClick={
                    restoreSound ?? (() => change({ listen: !call.listen }))
                  }
                  aria-pressed={call.listen}
                >
                  {call.listen ? (
                    <Headphones size={18} aria-hidden="true" />
                  ) : (
                    <HeadphoneOff size={18} aria-hidden="true" />
                  )}
                </button>
                <button
                  type="button"
                  aria-label="출력 옵션"
                  title="출력 옵션"
                  popoverTarget={output}
                >
                  <ChevronDown size={13} aria-hidden="true" />
                </button>
              </div>
              <DockMenu id={output} title="출력 옵션">
                <span>듣기 · {languages[room.listenLang]}</span>
                {restoreSound && (
                  <button type="button" onClick={restoreSound}>
                    소리 켜기
                  </button>
                )}
                <button type="button" onClick={toggleTranslate}>
                  {call.translate ? "원음으로 듣기" : "번역음으로 듣기"}
                </button>
                {!call.demo && call.translate && (
                  <>
                    <InterpretationVolume />
                    <OriginalVolumes room={room} />
                  </>
                )}
              </DockMenu>
            </>
          )}
          <button
            type="button"
            disabled={!openSettings}
            aria-label="설정"
            title={openSettings ? "방 설정" : "실제 방에서 설정할 수 있어요."}
            aria-haspopup="dialog"
            onClick={openSettings}
          >
            <Settings size={19} aria-hidden="true" />
          </button>
          {profileOpen && (
            <RoomDialog title="내 프로필" close={() => setProfileOpen(false)}>
              <div className="cr-actions">
                <RoomAvatar nickname={me.nickname} />
                <b>{me.nickname}</b>
                <small>
                  {room.hostId === me.id ? "방장" : "참여자"} · {call.status}
                </small>
              </div>
              <p>
                {gameName(room.game)} · {room.name}
              </p>
              <p>
                말하기 · {languages[room.speakLang]}
                <br />
                듣기 · {languages[room.listenLang]}
              </p>
              {!call.demo && (
                <small>
                  말하기와 듣기 언어는 방 설정의 ‘통역 언어’에서 바꿀 수 있어요.
                </small>
              )}
              {!call.demo && (
                <div className="cr-actions">
                  <Link to="/screens/set-display">화면 설정</Link>
                  <Link to="/screens/set-keys">단축키 설정</Link>
                </div>
              )}
              {sidebar && member && (
                <footer className="cr-actions">
                  <Link to="/screens/set-profile">프로필 설정</Link>
                  <LogoutButton />
                </footer>
              )}
            </RoomDialog>
          )}
        </div>
      )}
    </section>
  );
}
