import { useDisplay } from "../../shared/display/language";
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
  const { t } = useDisplay();
  const id = useId();
  return (
    <div className="cr-volume">
      <label htmlFor={id}>{t(label)}</label>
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
  const { t } = useDisplay();
  return (
    <VolumeSlider
      label={t("통역 음량")}
      volume={useRoomCall((s) => s.interpretationVolume)}
      max={200}
      onChange={setRoomInterpretationVolume}
    />
  );
}

/** 통역해서 듣는 언어마다 원음을 얼마나 함께 들을지 정한다. */
function OriginalVolumes({ room }: { room: Room }) {
  const { t } = useDisplay();
  const volumes = useRoomCall((s) => s.originalVolumes);
  const langs = new Set(
    room.participants
      .filter((p) => p.id !== room.myId && p.speakLang !== room.listenLang)
      .map((p) => p.speakLang),
  );
  return [...langs].map((lang) => (
    <VolumeSlider
      key={lang}
      label={t("{0} 원음 함께 듣기", languages[lang])}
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
  const { t } = useDisplay();
  const [open, setOpen] = useState(false);
  return (
    <div
      id={id}
      className="cr-dock-menu"
      popover="auto"
      role="group"
      aria-label={t(title)}
      onToggle={(event) => setOpen(event.newState === "open")}
    >
      {open && (
        <>
          <b>{t(title)}</b>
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
  const { t } = useDisplay();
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
      aria-label={t("통화 제어")}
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
              title={t("방으로 돌아가기")}
            >
              {status}
              <span className="sr-only">{t("방으로 돌아가기")}</span>
            </Link>
          ) : (
            <div className="cr-status">{status}</div>
          )}
          {tools && (
            <button
              type="button"
              aria-label={t("음성 연결 정보")}
              title={t("음성 연결 정보")}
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
          <DockMenu id={info} title={t("음성 연결 정보")}>
            <span>
              {call.status} · {room.name}
            </span>
            {connected && (
              <span>
                {t("통화 중")} {memberCount}
                {t("명")}
              </span>
            )}
            <span>
              {speaker
                ? speaker.nickname + t("님이 말하는 중")
                : call.mic
                  ? t("마이크 켜짐")
                  : t("마이크 꺼짐")}
            </span>
          </DockMenu>
          <div className="cr-controls" role="group" aria-label={t("통화 도구")}>
            <button
              type="button"
              aria-label={t("통역")}
              title={call.translate ? t("통역 끄기") : t("통역 켜기")}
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
              aria-label={t("화면 공유")}
              title={t(
                sharing ? "화면 공유 끝내기" : shareBlocked || "화면 공유",
              )}
              aria-pressed={sharing}
              onClick={toggleShare}
            >
              <MonitorUp size={19} aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label={t("용어집 열기")}
              title={t("방 용어집")}
              disabled={!openGlossary}
              aria-haspopup="dialog"
              onClick={openGlossary}
            >
              <BookOpen size={18} aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label={t("목소리 설정 열기")}
              title={
                openVoice
                  ? t("내 목소리")
                  : t("목소리 설정을 사용할 수 없어요.")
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
      {me && (
        <div className="cr-profile">
          <button
            type="button"
            className="cr-profile-info"
            aria-label={t("내 프로필")}
            title={t("내 프로필")}
            aria-haspopup="dialog"
            aria-expanded={profileOpen}
            onClick={() => setProfileOpen(true)}
          >
            <span className="cr-presence" data-online={online}>
              <RoomAvatar nickname={me.nickname} />
            </span>
            <span>
              <b>{me.nickname}</b>
              <small title={t(roleLabel)}>
                {tools
                  ? online
                    ? t("온라인")
                    : t("연결 확인 중")
                  : t(roleLabel)}
              </small>
            </span>
          </button>
          {tools && (
            <>
              <div className="cr-split">
                <button
                  type="button"
                  aria-label={t("마이크")}
                  title={t(micHint)}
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
                  aria-label={t("입력 옵션")}
                  title={t("입력 옵션")}
                  popoverTarget={input}
                >
                  <ChevronDown size={13} aria-hidden="true" />
                </button>
              </div>
              <DockMenu id={input} title={t("입력 옵션")}>
                <span>
                  {t("말하기 ·")} {t(languages[room.speakLang])}
                </span>
                <button type="button" onClick={toggleMic}>
                  {t(micHint)}
                </button>
              </DockMenu>
              <div className="cr-split">
                <button
                  type="button"
                  aria-label={t("듣기")}
                  title={t(listenHint)}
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
                  aria-label={t("출력 옵션")}
                  title={t("출력 옵션")}
                  popoverTarget={output}
                >
                  <ChevronDown size={13} aria-hidden="true" />
                </button>
              </div>
              <DockMenu id={output} title={t("출력 옵션")}>
                <span>
                  {t("듣기 ·")} {t(languages[room.listenLang])}
                </span>
                {restoreSound && (
                  <button type="button" onClick={restoreSound}>
                    {t("소리 켜기")}
                  </button>
                )}
                <button type="button" onClick={toggleTranslate}>
                  {call.translate ? t("원음으로 듣기") : t("번역음으로 듣기")}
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
            aria-label={t("설정")}
            title={
              openSettings ? t("방 설정") : t("실제 방에서 설정할 수 있어요.")
            }
            aria-haspopup="dialog"
            onClick={openSettings}
          >
            <Settings size={19} aria-hidden="true" />
          </button>
          {profileOpen && (
            <RoomDialog
              title={t("내 프로필")}
              close={() => setProfileOpen(false)}
            >
              <div className="cr-actions">
                <RoomAvatar nickname={me.nickname} />
                <b>{me.nickname}</b>
                <small>
                  {room.hostId === me.id ? t("방장") : t("참여자")} ·{" "}
                  {call.status}
                </small>
              </div>
              <p>
                {t(gameName(room.game))} · {room.name}
              </p>
              <p>
                {t("말하기 ·")} {t(languages[room.speakLang])}
                <br />
                {t("듣기 ·")} {t(languages[room.listenLang])}
              </p>
              {!call.demo && (
                <small>
                  {t(
                    "말하기와 듣기 언어는 방 설정의 ‘통역 언어’에서 바꿀 수 있어요.",
                  )}
                </small>
              )}
              {sidebar && member && (
                <footer className="cr-actions">
                  <Link to="/screens/set-profile">{t("프로필 설정")}</Link>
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
