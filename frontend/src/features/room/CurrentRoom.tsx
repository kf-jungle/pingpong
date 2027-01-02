import { useDisplay } from "../../shared/display/language";
import { channelPath } from "../channel/serverApi";
import { useMember } from "../account/account";
import { RoomTermsStatus } from "./RoomPreferences";
import { ParticipantItem } from "./ParticipantItem";
import { createPortal } from "react-dom";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { useSession, useRoomConsentEntry } from "./session";
import {
  BookOpen,
  Captions,
  CircleDot,
  Speech,
  MessageSquare,
  Mic,
  MicOff,
  PhoneOff,
  Crown,
  LogOut,
  Settings,
  Copy,
  Check,
  AudioLines,
  UserPlus,
  Users,
  Languages,
  ChevronDown,
  House,
  PanelLeft,
  RotateCw,
  Timer,
} from "lucide-react";
import { gameName, languages, mapName, type RoomSession } from "./roomApi";
import { LanguageChoice } from "./formFields";
import "./currentRoom.css";

import {
  connectRoomSession,
  changeRoom,
  leaveRoomSession,
  refreshRoomSession,
  issueRoomCode,
  useRoomSession,
} from "./roomSession";
import { useRoom, type Room } from "./useRoom";
import { enrollmentSeconds } from "../voice/speechSelection";
import { useEnrollment } from "../voice/roomEnrollment";
import {
  RoomVoice as RoomVoiceSettings,
  VoicePreference,
} from "../voice/RoomVoice";
import { RoomConsentSettings } from "../settings/RoomConsentSettings";
import { RoomAvatar } from "./RoomAvatar";
import { CallDock, InterpretationVolume } from "./CallDock";
import { useAudio } from "../call/audioSettings";
import { CallBar, CallStatusRetry, ShareNotice } from "./RoomCallBar";
import { RoomDialog } from "./RoomDialog";
import { RoomGame } from "./RoomGame";
import { RoomReport } from "./RoomReport";
import { RoomParticipants } from "./RoomParticipants";
import { InviteMessage } from "./InviteMessage";
import { usePhone } from "../../shared/phone";
import { AgentButton } from "../agent/AgentButton";
import { useAgentWindow } from "../agent/agentWindow";
import { ReadAloudSwitch } from "../agent/ReadAloudSwitch";
import { RoomGlossary } from "../glossary/RoomGlossary";
import { RoomMovePreview } from "./RoomMovePreview";
import { RoomShares, ShareDialog } from "./RoomShare";
import { shareUnavailable } from "../call/screenShare";
import { connectionLabels, interpretationLabels } from "../call/callLabels";
import type { CallState } from "../call/liveCall";
import { RoomStatusBanner } from "../call/RoomStatusBanner";
import {
  joinRoomCall,
  awaitingCallRestore,
  leaveRoomCall,
  setRoomMicrophone,
  startRoomSound,
  stopRoomShare,
  useRoomCall,
} from "./roomCall";
import {
  saveRoomSettings,
  setRoomInterpretationEnabled,
  useRoomSettings,
} from "./roomSettings";
import {
  CallDemo,
  DeviceCheck,
  type CallView,
  type DemoState,
  ExitDialog,
} from "./RoomCallDemo";

function shareInviteUrl(url: string, code: string | null) {
  const { origin, pathname } = new URL(url);
  // 로컬 서버가 기본 운영 주소를 돌려줘도 개발 중인 방은 같은 로컬 웹에서 연다.
  const local =
    ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname) &&
    origin === "https://ping-pong.tech";
  const base = local ? location.origin : origin;
  return code ? base + "/" + code : local ? base + pathname : url;
}

function HostInvite({
  session,
  invite,
  compact = false,
}: {
  compact?: boolean;
  session: RoomSession;
  invite: NonNullable<Room["invite"]>;
}) {
  const { t } = useDisplay();
  const input = useRef<HTMLInputElement>(null);
  const [notice, setNotice] = useState("");
  const issuing = useRoomSession((s) => s.issuingCode || s.removing);
  const issueError = useRoomSession((s) => s.issueError);
  const digits = useRef<HTMLElement>(null);
  const code = issuing ? null : invite.code;
  useEffect(() => {
    if (!compact || !notice) return;
    const timer = setTimeout(() => setNotice(""), 2200);
    return () => clearTimeout(timer);
  }, [compact, notice]);
  const link = issuing ? "" : shareInviteUrl(invite.url, code);
  async function copy(value: string, kind: "링크" | "코드") {
    const state = useRoomSession.getState();
    if (
      state.issuingCode ||
      state.removing ||
      state.invite?.inviteUrl !== invite.url ||
      state.invite.roomCode !== code
    )
      return;
    try {
      await navigator.clipboard.writeText(value);
      setNotice(
        kind === "링크" ? "초대 링크를 복사했어요." : "초대 코드를 복사했어요.",
      );
    } catch {
      if (kind === "링크") {
        input.current?.focus();
        input.current?.select();
      } else if (digits.current) {
        const range = document.createRange();
        range.selectNodeContents(digits.current);
        const selection = window.getSelection();
        selection?.removeAllRanges();
        selection?.addRange(range);
      }
      setNotice(
        kind === "링크"
          ? "선택한 링크를 직접 복사해 주세요."
          : "선택한 코드를 직접 복사해 주세요.",
      );
    }
  }
  if (compact)
    return (
      <div className="cr-quick-code">
        {code ? (
          <button
            type="button"
            aria-label={t("상단 초대 코드 복사")}
            title={t("초대 코드 복사")}
            onClick={() => void copy(code, "코드")}
          >
            <strong ref={digits}>{code}</strong>
            {notice === "초대 코드를 복사했어요." ? (
              <Check size={16} aria-hidden="true" />
            ) : (
              <Copy size={15} aria-hidden="true" />
            )}
          </button>
        ) : (
          <button
            type="button"
            disabled={issuing}
            onClick={() => void issueRoomCode(session, null)}
          >
            {issuing
              ? t("코드 확인 중…")
              : issueError
                ? t("코드 발급 재시도")
                : t("초대 코드 발급")}
          </button>
        )}
        {notice && <span role="status">{t(notice)}</span>}
        {!code && issueError && !issuing && (
          <span role="alert">{t(issueError)}</span>
        )}
      </div>
    );
  return (
    <section className="cr-invite">
      <b>{t("초대 링크")}</b>
      <div className="cr-share">
        <input
          ref={input}
          aria-label={t("초대 링크")}
          value={link}
          placeholder={t("초대 링크 확인 중…")}
          readOnly
          onFocus={(e) => e.currentTarget.select()}
        />
        <button
          className="cr-primary"
          type="button"
          disabled={issuing}
          onClick={() => void copy(link, "링크")}
        >
          {t("초대 링크 복사")}
        </button>
      </div>
      <InviteMessage session={session} link={link} />
      <div className="cr-actions">
        <b>{t("초대 코드")}</b>
        <button
          type="button"
          className="cr-issue"
          disabled={issuing}
          onClick={() => {
            setNotice("");
            void issueRoomCode(session, invite.code);
          }}
        >
          <RotateCw size={16} aria-hidden="true" />
          {invite.code ? t("코드 재발급") : t("코드 발급")}
        </button>
      </div>{" "}
      <div className="cr-share">
        <strong ref={digits} data-room-code="" aria-live="polite">
          {issuing ? t("확인 중…") : (code ?? t("숫자 6자리"))}
        </strong>
        {code && (
          <button
            type="button"
            aria-label={t("초대 코드 복사")}
            onClick={() => void copy(code, "코드")}
          >
            {t("초대 코드 복사")}
          </button>
        )}
      </div>
      {notice && <small role="status">{t(notice)}</small>}
      {issueError && <p role="alert">{t(issueError)}</p>}
      <small>
        {t("코드를 재발급하면 이전 코드와 해당 숫자로 끝나는 링크가 만료돼요.")}
      </small>
    </section>
  );
}

function ConnectedRoom({
  session,
  home,
}: {
  session: RoomSession;
  home: boolean;
}) {
  const { t } = useDisplay();
  const navigate = useNavigate();
  const room = useRoom(session);
  const { connectionState, authErrorCode, removedByHost, syncErrorCode } =
    useRoomSession();
  const accessLost = connectionState === "disconnected" && !!authErrorCode;
  function reenter() {
    if (
      useSession.getState().current !== session ||
      useRoomSession.getState().connectionState !== "disconnected"
    )
      return;
    useSession.setState({ current: null });
    void navigate("/screens/code", { replace: true });
  }
  if (!room)
    return (
      <section
        className={home ? "cr-ui cr-feedback" : "cr-ui cr-lobby cr-feedback"}
        onClick={(event) => event.stopPropagation()}
      >
        {/* 방 정보를 받지 못해도 통화는 이어지므로 마이크를 끌 수 있어야 한다. */}
        <CallBar />
        {accessLost || syncErrorCode ? (
          <>
            <p role="alert">
              {removedByHost
                ? t("방장이 회원님을 내보냈어요.")
                : accessLost
                  ? t(
                      "방이 종료됐거나 입장 권한이 만료됐어요. 새 초대 코드를 입력해 주세요.",
                    )
                  : t("방 정보를 불러오지 못했어요.")}
            </p>
            {!removedByHost && (
              <button
                type="button"
                className="cr-primary"
                onClick={() => {
                  if (useSession.getState().current !== session) return;
                  if (accessLost)
                    connectRoomSession({
                      ...session,
                      previousAccessError: authErrorCode,
                    });
                  else void refreshRoomSession();
                }}
              >
                {t("다시 확인")}
              </button>
            )}
            {accessLost && (
              <button type="button" onClick={reenter}>
                {t("초대 코드 입력")}
              </button>
            )}
          </>
        ) : connectionState === "reconnecting" ? (
          <RoomStatusBanner />
        ) : (
          <p role="status">{t("참여자를 확인하고 있어요.")}</p>
        )}
      </section>
    );
  return (
    <>
      {home && <RoomStatusBanner />}
      <RoomView
        key={session.roomId + ":" + session.participantId}
        room={room}
        session={session}
        home={home}
      />
    </>
  );
}

export function CurrentRoom({ session }: { session: RoomSession }) {
  return <ConnectedRoom session={session} home={false} />;
}

export function ActiveRoomHome({ session }: { session: RoomSession }) {
  return <ConnectedRoom session={session} home />;
}

const sample: Room = {
  name: "저녁 스쿼드",
  game: "pubg",
  capacity: 4,
  map: null,
  visibility: "private",
  hostId: "demo-host",
  myId: "demo-host",
  speakLang: "ko",
  listenLang: "ko",
  interpretationOn: true,
  participants: [
    { id: "demo-host", nickname: "도윤", speakLang: "ko" },
    { id: "demo-guest", nickname: "Alex", speakLang: "en" },
  ],
  invite: null,
};

export function RoomPreview() {
  const [guest, setGuest] = useState(false);
  const [home, setHome] = useState(false);
  const room: Room = guest
    ? { ...sample, myId: "demo-guest", speakLang: "en", listenLang: "en" }
    : sample;
  return (
    <RoomView
      key={room.myId}
      room={room}
      home={home}
      preview={{
        toggleRole: () => setGuest(!guest),
        toggleHome: () => setHome(!home),
      }}
    />
  );
}

function Count({
  room,
  count = room.participants.length,
}: {
  room: Room;
  count?: number;
}) {
  const { t } = useDisplay();
  return (
    <>
      {count}
      {room.capacity === null ? "" : " / " + room.capacity}
      {t("명")}
    </>
  );
}

/** 통화에 연결된 상대의 말을 지금 무엇으로 듣는지 */
function heardAs(replaced: boolean, originalPercent = 0) {
  if (!replaced) return "원음";
  return originalPercent > 0 ? "원음+번역음" : "번역음";
}

function Members({
  room,
  participants,
  compact,
  call,
}: {
  room: Room;
  participants: Room["participants"];
  compact?: boolean;
  call: CallView;
}) {
  const { t } = useDisplay();
  const volumes = useRoomCall((s) => s.call?.volumes);
  const originalVolumes = useRoomCall((s) => s.originalVolumes);
  const muted = useRoomSession((s) => s.mutedParticipants);
  return (
    <ul
      className={compact ? "cr-list" : "cr-members"}
      aria-label={
        call.demo
          ? t("참여자")
          : call.live
            ? t("음성 채널 참여자")
            : t("방 참여자")
      }
    >
      {participants.map((person) => {
        const host = person.id === room.hostId;
        const talking = call.speaking.includes(person.id);
        const self = person.id === room.myId;
        // 상대의 이전 통화 이력이나 실제 수신 여부는 알 수 없다.
        const state = !call.live
          ? self
            ? call.selfStatus
            : "방 참여 중"
          : talking
            ? "말하는 중"
            : self && !call.listen
              ? "듣기 꺼짐"
              : self || call.demo
                ? "듣는 중"
                : "통화 중";
        // 듣기를 껐거나 브라우저가 소리를 막으면 아무것도 들리지 않는다.
        const hearing =
          !call.demo && call.listen && volumes && person.id in volumes
            ? muted.includes(person.id)
              ? "음소거"
              : heardAs(
                  volumes[person.id] === 0,
                  originalVolumes[person.speakLang],
                )
            : null;
        // 상대의 마이크가 켜져 있는지는 아직 받지 않으므로 실제 통화에서는 보여 주지 않는다.
        const mic = !self ? (
          <Mic size={16} aria-hidden="true" />
        ) : !call.mic ? (
          <MicOff size={16} role="img" aria-label={t("마이크 꺼짐")} />
        ) : (
          <Mic size={16} role="img" aria-label={t("마이크 켜짐")} />
        );
        return (
          <ParticipantItem
            key={person.id}
            id={person.id}
            nickname={person.nickname}
            enabled={!self && !call.demo && call.live}
            talking={talking}
          >
            <div>
              <b>{person.nickname}</b>
              {self && <small> {t("나")}</small>}
              {host && (
                <Crown
                  className="cr-host"
                  size={15}
                  role="img"
                  aria-label={t("방장")}
                />
              )}
              {!compact && (
                <small className="cr-state">
                  {person.speakLang.toUpperCase()}
                  <span>{t(state)}</span>
                  {hearing && <span>{t(hearing)}</span>}
                </small>
              )}
            </div>
            {talking && (
              <AudioLines size={compact ? 16 : 23} aria-hidden="true" />
            )}
            {!talking && call.live && (self || (!compact && call.demo)) && mic}
            {compact && <small>{person.speakLang.toUpperCase()}</small>}
          </ParticipantItem>
        );
      })}
    </ul>
  );
}

function interpretationInfo(
  room: Room,
  call: CallState,
  enabled: boolean,
  originalVolumes: Partial<Record<string, number>>,
  deafened: boolean,
) {
  if (call.connection !== "connected")
    return {
      label: connectionLabels[call.connection],
      message: "연결될 때까지 목소리가 들리지 않을 수 있어요.",
    };
  if (call.soundBlocked)
    return {
      label: "소리 차단됨",
      message: "브라우저가 소리를 막고 있어요. ‘소리 켜기’를 눌러 주세요.",
    };
  if (deafened)
    return {
      label: "듣기 꺼짐",
      message: "듣기를 꺼서 상대의 말이 들리지 않아요. 마이크는 그대로예요.",
    };
  if (!enabled)
    return {
      label: "통역 꺼짐 · 원음",
      message:
        "통역이 꺼져 있어 상대의 말을 원음으로 들어요. 다른 사람이 듣는 소리는 바뀌지 않아요.",
    };
  const others = Object.keys(call.volumes);
  if (!others.length)
    return {
      label: "통역 대기",
      message: "다른 참여자가 통화에 연결하면 목소리가 들려요.",
    };
  // 방 명단과 실제 통화 명단이 다를 수 있다. 언어가 확인된 상대만 비교한다.
  if (
    call.interpretation === "off" &&
    others.every(
      (id) =>
        room.participants.find((p) => p.id === id)?.speakLang ===
        room.listenLang,
    )
  )
    return {
      label: "같은 언어 · 원음",
      message: "상대의 말하기 언어와 내 듣기 언어가 같아 원음으로 들어요.",
    };
  return {
    label: {
      ok: room.participants.every(
        ({ id, speakLang }) =>
          !(id in call.volumes) ||
          heardAs(call.volumes[id] === 0, originalVolumes[speakLang]) ===
            "번역음",
      )
        ? "번역음 재생 중"
        : "원음과 번역음",
      preparing: "통역 준비 중 · 원음",
      failed: "통역 실패 · 원음",
      off: "원음",
    }[call.interpretation],
    message: interpretationLabels[call.interpretation],
  };
}

function RoomVoice({
  call,
  error,
  interpretationOn,
  message,
}: {
  message: string;
  call: CallState;
  error: string;
  interpretationOn: boolean;
}) {
  const { t } = useDisplay();
  const reconnecting = call.connection !== "connected";
  return (
    <div className="cr-empty">
      <h2>
        {reconnecting
          ? t("통화에 다시 연결하고 있어요")
          : Object.keys(call.volumes).length
            ? t("통화에 연결됐어요")
            : call.micOn
              ? t("혼자 대기 중 · 마이크 켜짐")
              : t("혼자 대기 중 · 마이크 꺼짐")}
      </h2>
      <p role="status">{t(message)}</p>
      <small>{t("수화기 버튼을 누르면 통화만 끝나고 방에는 남아요.")}</small>
      {error && <p role="alert">{t(error)}</p>}
      {interpretationOn && <InterpretationVolume />}
      <div className="cr-actions">
        {call.soundBlocked && (
          <button type="button" className="cr-dark" onClick={startRoomSound}>
            {t("소리 켜기")}
          </button>
        )}
        {!call.micOn && (
          <button
            type="button"
            className="cr-primary"
            onClick={() => void setRoomMicrophone(true)}
          >
            <MicOff size={18} aria-hidden="true" />
            {t("마이크 켜기")}
          </button>
        )}
      </div>
    </div>
  );
}

function RoomLanguageSettings({ room }: { room: Room }) {
  const { t } = useDisplay();
  const { pending, error } = useRoomSettings();
  const speakLang = pending.speakLang ?? room.speakLang;
  const listenLang = pending.listenLang ?? room.listenLang;
  return (
    <>
      <p>{t("내 언어")}</p>
      <LanguageChoice
        label={t("내 언어")}
        name="room_speak_lang"
        value={speakLang}
        onChange={(lang) => {
          if (lang !== speakLang) saveRoomSettings({ speakLang: lang });
        }}
      />
      <p>{t("듣기 언어")}</p>
      <LanguageChoice
        label={t("듣기 언어")}
        name="room_listen_lang"
        value={listenLang}
        onChange={(lang) => {
          if (lang !== listenLang) saveRoomSettings({ listenLang: lang });
        }}
      />
      <small role="status">
        {pending.speakLang || pending.listenLang
          ? t("저장하고 있어요…")
          : t("고르면 바로 저장되고 다음 말부터 적용돼요.")}
      </small>
      {error && (
        <p role="alert" className="room-error">
          {t(error)}
        </p>
      )}
      <small>
        {t(
          "상대의 말하기 언어와 내 듣기 언어가 같으면 통역이 켜져 있어도 원음이 들려요.",
        )}
      </small>
    </>
  );
}

type Panel =
  | "language"
  | "share"
  | "settings"
  | "glossary"
  | "report"
  | "voice"
  | "consent"
  | "invite"
  | "members"
  | "devices"
  | "exit"
  | "ended"
  | "result"
  | "create"
  | "join";
export function RoomView({
  sidebar = false,
  room,
  home,
  session,
  preview: previewControls,
}: {
  room: Room;
  sidebar?: boolean;
  home: boolean;
  session?: RoomSession;
  preview?: { toggleRole: () => void; toggleHome: () => void };
}) {
  const { t } = useDisplay();
  const preview = import.meta.env.DEV ? previewControls : undefined;
  const member = useMember();
  const phone = usePhone();
  const asking = useAgentWindow((s) => s.open) && !!session;
  const online = useRoomSession((s) => s.connectionState === "connected");
  const [panel, setPanel] = useState<Panel | null>(null);
  const [expanded, setExpanded] = useState(
    () => !window.matchMedia?.("(max-width: 720px)").matches,
  );
  const current = useSession((s) => s.current);
  const [demo, setDemo] = useState<DemoState>({
    live: false,
    mic: false,
    listen: true,
    translate: true,
    original: false,
    captions: true,
  });
  const restoring = useRoomCall(awaitingCallRestore);
  const {
    call: voice,
    connecting,
    restoring: resuming,
    leftCall,
    originalOnly,
    originalVolumes,
    error: voiceError,
  } = useRoomCall();
  const notice = useAudio((s) => s.notice);
  const deafened = useAudio((s) => s.deafened);
  const settingsError = useRoomSettings((s) => s.error);
  const turningOn = useRoomSettings((s) => !!s.pending.interpretationOn);
  // 언어 창이 열려 있으면 그 안에서 알린다.
  const alerts = !preview && (
    <>
      {voice && notice && <p role="alert">{t(notice)}</p>}
      {settingsError && panel !== "language" && (
        <p role="alert">{t(settingsError)}</p>
      )}
      {panel !== "share" && <ShareNotice />}
    </>
  );
  const connected = voice?.connection === "connected";
  const pendingStatus = connecting
    ? resuming
      ? "통화 재연결 중"
      : "통화 연결 중"
    : voiceError
      ? "통화 연결 실패"
      : leftCall
        ? "통화에서 나감"
        : "통화 참여 전";
  const translate = room.interpretationOn && !originalOnly;
  const interpretation = voice
    ? interpretationInfo(room, voice, translate, originalVolumes, deafened)
    : null;
  const other = room.participants.find((p) => p.id !== room.myId);
  const call: CallView = preview
    ? {
        ...demo,
        demo: true,
        selfStatus: "연결 대기",
        status: demo.live ? "음성 연결됨 · 시연" : "음성 연결 대기",
        speaking: demo.live && other ? [other.id] : [],
        present: room.participants.map((p) => p.id),
      }
    : {
        demo: false,
        live: !!voice,
        mic: !!voice?.micOn,
        listen: !voice?.soundBlocked && !deafened,
        translate,
        original: false,
        captions: false,
        selfStatus: voice ? connectionLabels[voice.connection] : pendingStatus,
        status: voice
          ? "음성 " + connectionLabels[voice.connection]
          : connecting || voiceError || leftCall
            ? pendingStatus
            : "음성 연결 대기",
        speaking: connected ? voice.speaking : [],
        present: connected ? [room.myId, ...Object.keys(voice.volumes)] : [],
      };
  // LiveKit에 연결하기 전에는 다른 사람의 통화 여부를 알 수 없다.
  const showRoomMembers =
    !preview && !voice && !connecting && !leftCall && !voiceError;
  const members = showRoomMembers
    ? room.participants
    : room.participants.filter((person) => call.present.includes(person.id));
  function change(update: Partial<DemoState>) {
    if (preview) setDemo({ ...demo, ...update });
    else if (update.mic !== undefined) void setRoomMicrophone(update.mic);
    else if (update.listen !== undefined)
      useAudio.setState({ deafened: !update.listen });
    else if (update.translate !== undefined)
      setRoomInterpretationEnabled(update.translate);
  }
  const leaving = useRoomSession((s) => s.leaving);
  const leaveError = useRoomSession((s) => s.leaveError);
  const changingRoom = useRoomSession((s) => s.changingRoom);
  const changingVisibility = !!changingRoom && "visibility" in changingRoom;
  const roomChangeError = useRoomSession((s) => s.roomChangeError);
  const host = room.hostId === room.myId;
  const alone = host && room.participants.length === 1;
  const consentEntry = useRoomConsentEntry("room");
  const cloneOn = useRoomSession(
    (s) => s.mySettings?.voiceCloneOn && s.voiceCloneStatus?.state !== "failed",
  );
  const enrollment = useEnrollment((s) => s.phase);
  const enrollmentIssue = useEnrollment((s) => s.issue);
  const collected = useEnrollment((s) => s.seconds);
  const cloneLabel =
    enrollment === "starting"
      ? "등록 시작 중"
      : enrollment === "collecting"
        ? `${call.mic ? "목소리 수집 중" : "수집 일시정지"} ${collected.toFixed(1)}/${enrollmentSeconds}초`
        : enrollment === "preparing"
          ? "복제 준비 중"
          : enrollment === "stopping"
            ? "등록 취소 중"
            : enrollmentIssue
              ? "등록 확인"
              : consentEntry?.consent.voiceEnrollment
                ? cloneOn
                  ? "내 목소리 사용 중"
                  : "복제 꺼짐"
                : undefined;
  const canEditConsent = !!session && session === current && !!consentEntry;
  const canInvite = host && !!room.invite && !!session;

  const close = () => setPanel(null);
  const invite = () => setPanel("invite");
  const leave = session && (
    <button
      type="button"
      className="cr-leave"
      onClick={() => setPanel("exit")}
      disabled={leaving}
    >
      <LogOut size={18} aria-hidden="true" />
      {leaving ? t("나가는 중…") : t("방 나가기")}
    </button>
  );
  const exit =
    !preview && (voice || connecting) ? (
      <button
        type="button"
        className="cr-danger"
        title={t("통화만 종료하고 방에 남기")}
        aria-label={t("통화만 종료")}
        aria-description={t("방에는 계속 참여해요.")}
        disabled={restoring}
        onClick={leaveRoomCall}
      >
        <PhoneOff size={18} aria-hidden="true" />
      </button>
    ) : (
      preview && (
        <button
          type="button"
          className="cr-danger"
          title={host ? t("방 종료") : t("퇴장")}
          aria-label={host ? t("방 종료") : t("퇴장")}
          onClick={() => setPanel("exit")}
        >
          <PhoneOff size={18} aria-hidden="true" />
          <span>{host ? t("방 종료") : t("퇴장")}</span>
        </button>
      )
    );
  const demoBar = preview && (
    <div className="cr-preview">
      <strong>{t("임시방 시연")}</strong>
      <button type="button" onClick={preview.toggleRole}>
        {host ? t("참여자로 보기") : t("방장으로 보기")}
      </button>
      {!host && (
        <button type="button" onClick={() => setPanel("ended")}>
          {t("방 종료 안내 시연")}
        </button>
      )}
      <button type="button" onClick={() => setPanel("create")}>
        {t("새 방 만들기 시연")}
      </button>
      <button type="button" onClick={() => setPanel("join")}>
        {t("다른 방 입장 시연")}
      </button>
      <Link to="/screens/home">{t("시연 끝내기")}</Link>
    </div>
  );
  const modal =
    panel === "language" ? (
      <RoomDialog title={t("통역 언어")} close={close}>
        <RoomLanguageSettings room={room} />
      </RoomDialog>
    ) : panel === "share" ? (
      <ShareDialog close={close} />
    ) : panel === "settings" ? (
      <RoomDialog title={t("방 설정")} close={close}>
        {session && !room.voiceChannel && (
          <section className="cr-feedback">
            <strong aria-live="polite">
              {t("공개 범위 ·")}{" "}
              {room.visibility === "public" ? t("공개") : t("비공개")}
            </strong>
            {host && (
              <>
                <small>
                  {room.visibility === "public"
                    ? t(
                        "비공개로 바꾸면 파티 목록에서만 숨겨져요. 기존 초대는 유지돼요.",
                      )
                    : t(
                        "공개하면 빈자리가 있을 때 회원이 파티 목록에서 이 방을 찾아 입장할 수 있어요.",
                      )}
                </small>
                <button
                  type="button"
                  disabled={leaving || !!changingRoom}
                  onClick={() =>
                    void changeRoom(session, {
                      visibility:
                        room.visibility === "public" ? "private" : "public",
                    })
                  }
                >
                  {changingVisibility
                    ? t("변경 중…")
                    : room.visibility === "public"
                      ? t("비공개로 변경")
                      : t("공개로 변경")}
                </button>
                {roomChangeError && "visibility" in roomChangeError.change && (
                  <p role="alert">{t(roomChangeError.message)}</p>
                )}
              </>
            )}
          </section>
        )}
        {session && (
          <button type="button" onClick={() => setPanel("language")}>
            <Languages size={19} aria-hidden="true" />
            {t("통역 언어")}
          </button>
        )}
        {canEditConsent && (
          <>
            <button type="button" onClick={() => setPanel("voice")}>
              <Speech size={19} aria-hidden="true" />
              {t("내 목소리")}
            </button>
            <button type="button" onClick={() => setPanel("consent")}>
              <CircleDot size={19} aria-hidden="true" />
              {t("대화 기록 동의 설정")}
            </button>
          </>
        )}
        <button type="button" onClick={() => setPanel("glossary")}>
          <BookOpen size={19} aria-hidden="true" />
          {t("방 용어집")}
        </button>
        {/* 통화 품질을 재는 개발자용이라 배포한 웹에는 넣지 않는다. */}
        {import.meta.env.DEV && session && (
          <button type="button" onClick={() => setPanel("report")}>
            <Timer size={19} aria-hidden="true" />
            통역에 걸린 시간
          </button>
        )}
        {session && <ReadAloudSwitch />}
        <small>
          {t(
            "통화 중 헤드폰 옆 화살표에서 듣기 모드, 통역 음량과 원음 함께 듣기를 조절할 수 있어요.",
          )}
        </small>
      </RoomDialog>
    ) : panel === "glossary" ? (
      session && (
        <RoomDialog title={t("방 용어집")} close={close}>
          <RoomGlossary
            session={session}
            speakLang={room.speakLang}
            game={room.game}
            map={room.map}
            host={host}
          />
        </RoomDialog>
      )
    ) : panel === "voice" ? (
      canEditConsent && (
        <RoomDialog title={t("내 목소리")} close={close}>
          <RoomVoiceSettings />
          {enrollment === "idle" && <VoicePreference />}
          {enrollment === "idle" && (
            <Link to="/screens/voice-enroll">
              {t("직접 녹음 및 샘플 관리")}
            </Link>
          )}
        </RoomDialog>
      )
    ) : panel === "consent" ? (
      canEditConsent && (
        <RoomDialog title={t("대화 기록 동의 설정")} close={close}>
          <RoomConsentSettings target="room" />
        </RoomDialog>
      )
    ) : panel === "members" ? (
      host && session && <RoomParticipants session={session} close={close} />
    ) : panel === "invite" && canInvite ? (
      <RoomDialog title={t("참여자 초대")} close={close}>
        <p>
          {room.name} {t("· 현재")} <Count room={room} />
        </p>
        <HostInvite session={session} invite={room.invite!} />
      </RoomDialog>
    ) : panel === "exit" && session ? (
      <RoomDialog title={t("이 방에서 나갈까요?")} close={close}>
        <p>
          {alone
            ? t("마지막으로 나가면 방이 사라져요.")
            : host
              ? t("다른 참여자에게 방장이 넘어가요.")
              : t("방을 나가면 통화도 종료돼요.")}
        </p>
        {leaveError && <p role="alert">{t(leaveError)}</p>}
        <footer className="cr-actions">
          <button type="button" onClick={close}>
            {leaving ? t("닫기") : t("취소")}
          </button>
          <button
            type="button"
            className="cr-destructive"
            disabled={leaving}
            onClick={() => void leaveRoomSession(session)}
          >
            {leaving
              ? t("나가는 중…")
              : leaveError
                ? t("다시 시도")
                : t("나가기")}
          </button>
        </footer>
      </RoomDialog>
    ) : !import.meta.env.DEV ? null : panel === "report" ? (
      session && (
        <RoomDialog title="통역에 걸린 시간" close={close}>
          <RoomReport session={session} />
        </RoomDialog>
      )
    ) : panel === "devices" ? (
      <DeviceCheck
        close={close}
        start={() => {
          change({ live: true });
          close();
        }}
      />
    ) : panel === "create" || panel === "join" ? (
      preview && (
        <RoomMovePreview
          currentRoom={room.name}
          action={panel}
          close={close}
          returnToRoom={() => {
            close();
            if (home) preview.toggleHome();
          }}
        />
      )
    ) : panel && panel !== "invite" ? (
      <ExitDialog
        panel={panel}
        room={room}
        close={close}
        confirm={() => setPanel("result")}
        preview={!!preview}
      />
    ) : null;
  const dock = (
    <CallDock
      sidebar={sidebar}
      room={room}
      call={call}
      change={change}
      exit={exit}
      showConnection={!!preview || !leftCall}
      connected={preview ? call.live : connected}
      memberCount={members.length}
      openGlossary={session ? () => setPanel("glossary") : undefined}
      openVoice={canEditConsent ? () => setPanel("voice") : undefined}
      online={!!preview || online}
      openSettings={session ? () => setPanel("settings") : undefined}
      restoreSound={voice?.soundBlocked ? startRoomSound : undefined}
      sharing={!!voice?.sharing}
      shareBlocked={
        preview
          ? "시연에서는 화면을 공유할 수 없어요."
          : connected
            ? shareUnavailable()
            : "통화에 연결된 뒤 공유할 수 있어요."
      }
      toggleShare={voice?.sharing ? stopRoomShare : () => setPanel("share")}
    />
  );
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const findDock = useCallback(() => {
    setSlot(document.getElementById("temporary-room-dock"));
  }, []);
  if (sidebar)
    return (
      <div className="cr-ui cr-server-dock">
        {dock}
        {modal}
        {voiceError && <p role="alert">{t(voiceError)}</p>}
        {alerts}
        <CallStatusRetry />
      </div>
    );
  if (home)
    return (
      <section
        ref={preview ? undefined : findDock}
        className="cr-ui cr-home"
        aria-label={t("참여 중인 임시방")}
        onClick={(event) => event.stopPropagation()}
      >
        {slot && createPortal(<div className="cr-ui">{dock}</div>, slot)}
        {demoBar}
        <h2>{t("참여 중인 임시방")}</h2>
        <p>
          {!call.live
            ? t("음성 연결 대기 중이에요.")
            : preview
              ? t("홈에서도 모의 통화가 이어져요.")
              : voice?.connection === "connected"
                ? t("홈에서도 통화가 이어져요.")
                : t("통화에 다시 연결하고 있어요.")}{" "}
          {preview
            ? t("방 이동 시연 중에도 현재 방에 계속 참여해요.")
            : t("방으로 돌아가면 참여자와 통화 상태를 확인할 수 있어요.")}
        </p>
        {!preview && voiceError && <p role="alert">{t(voiceError)}</p>}
        {alerts}
        {!preview && <CallStatusRetry />}
        {!preview && voice?.soundBlocked && (
          <button type="button" className="cr-dark" onClick={startRoomSound}>
            {t("소리 켜기")}
          </button>
        )}
        <div className="cr-card">
          <span className="cr-tag">{host ? t("방장") : t("참여자")}</span>
          <h3>{room.name}</h3>
          <p>
            {t(gameName(room.game))} · <Count room={room} />
          </p>
          <div className="cr-avatars">
            {room.participants.map((p) => (
              <RoomAvatar key={p.id} nickname={p.nickname} standalone />
            ))}
          </div>
          <div className="cr-actions">
            {preview ? (
              <button
                type="button"
                className="cr-primary"
                onClick={preview.toggleHome}
              >
                {t("방으로 돌아가기")}
              </button>
            ) : (
              <Link className="cr-primary" to="/rooms/current">
                {t("방으로 돌아가기")}
              </Link>
            )}
            {canInvite && (
              <button type="button" onClick={invite}>
                {t("추가 초대")}
              </button>
            )}
            {!preview && voice && (
              <button
                type="button"
                className="cr-mic"
                aria-pressed={call.mic}
                onClick={() => change({ mic: !call.mic })}
              >
                {call.mic ? (
                  <Mic size={18} aria-hidden="true" />
                ) : (
                  <MicOff size={18} aria-hidden="true" />
                )}
                {t("마이크")}
              </button>
            )}
            {exit}
            {leave}
          </div>
          <small>
            {preview
              ? t("통화와 퇴장은 시연용이에요. 실제 방은 유지돼요.")
              : t("통화만 나가면 방에는 계속 참여해요.")}
          </small>
        </div>
        {modal}
      </section>
    );
  const joinCall =
    session && !voice && !connecting && !leaving
      ? () => void joinRoomCall(session, room)
      : undefined;
  const waiting = (
    <div className="cr-empty">
      {!preview && (connecting || voiceError || leftCall) ? (
        <>
          <h2>{t(pendingStatus)}</h2>
          {leftCall && (
            <p>
              {t("방에는 계속 참여 중이에요. 언제든 다시 통화할 수 있어요.")}
            </p>
          )}
        </>
      ) : (
        <>
          <h2>
            {alone && canInvite
              ? t("친구와 함께 통화해 보세요")
              : t("통화를 시작해 보세요")}
          </h2>
          <p>
            {alone && canInvite
              ? t("참여자를 초대하거나 먼저 통화를 시작하세요.")
              : t("음성 통화는 아직 연결되지 않았어요.")}
          </p>
        </>
      )}
      {!preview && voiceError && <p role="alert">{t(voiceError)}</p>}
      <div className="cr-actions">
        {alone && canInvite && (
          <button type="button" className="cr-dark" onClick={invite}>
            <UserPlus size={18} aria-hidden="true" />
            {t("참여자 초대")}
          </button>
        )}
        {preview ? (
          <button type="button" onClick={() => setPanel("devices")}>
            {t("기기 점검 후 통화하기")}
          </button>
        ) : (
          session && (
            <button
              type="button"
              className="cr-primary"
              disabled={!joinCall}
              onClick={joinCall}
            >
              {connecting ? t("연결하고 있어요") : t("통화 연결")}
            </button>
          )
        )}
      </div>
      <small>
        {preview
          ? t("기기 점검과 통화는 시연용이에요.")
          : t("마이크는 꺼진 채로 연결돼요.")}
      </small>
    </div>
  );
  const nickname = room.participants.find((p) => p.id === room.myId)?.nickname;
  const brand = (
    <>
      <img src="/pingpong.svg" width="34" height="34" alt="PingPong" />
      <span>
        {preview
          ? t(gameName(room.game))
          : nickname
            ? t("{0}님의 방", nickname)
            : room.name}
      </span>
    </>
  );
  return (
    <main
      className={"sc cr-ui cr-lobby" + (asking ? " ai-open" : "")}
      // 휴대폰에서는 AI 창이 화면을 모두 덮는다. 가려진 화면으로 초점이 넘어가지 않게 한다.
      inert={asking && phone}
    >
      <div className="cr-rail">
        <header>
          {preview ? (
            <button
              className="cr-brand"
              type="button"
              onClick={preview.toggleHome}
              aria-label={t("홈으로 이동")}
              title={t("홈으로 이동")}
            >
              {brand}
            </button>
          ) : member ? (
            <Link
              className="cr-brand"
              to="/screens/home"
              aria-label={t("PingPong 홈")}
              title={t("홈으로 이동")}
            >
              {brand}
              <House size={16} aria-hidden="true" />
            </Link>
          ) : (
            <div className="cr-brand">{brand}</div>
          )}
          <button
            type="button"
            aria-label={expanded ? t("사이드바 접기") : t("사이드바 열기")}
            aria-expanded={expanded}
            aria-controls="cr-details"
            onClick={() => setExpanded(!expanded)}
          >
            <PanelLeft size={18} aria-hidden="true" />
          </button>
        </header>
        <aside id="cr-details" aria-label={t("임시방 정보")} hidden={!expanded}>
          <h2>{t("음성 채널")}</h2>
          {room.voiceChannel && (
            <Link
              className="cr-voice-back"
              to={channelPath(room.voiceChannel.serverId, {
                type: "voice",
                channelId: room.voiceChannel.channelId,
              })}
            >
              {t("서버 음성방 · 파티 모집")}
            </Link>
          )}
          <div className="cr-channel-row" data-live={connected || !!preview}>
            {joinCall ? (
              <button
                type="button"
                className="cr-channel"
                aria-label={room.name + " " + t("음성 채널 입장")}
                title={t("통화 연결")}
                onClick={joinCall}
              >
                <AudioLines size={18} aria-hidden="true" />
                <b>{room.name}</b>
              </button>
            ) : (
              <div className="cr-channel">
                <AudioLines size={18} aria-hidden="true" />
                <b>{room.name}</b>
                {(preview || connected) && (
                  <small>
                    <Count room={room} count={members.length} />
                  </small>
                )}
              </div>
            )}
            {session && (
              <div className="cr-channel-actions">
                {canInvite && (
                  <button
                    type="button"
                    onClick={invite}
                    aria-label={t("채널에 초대")}
                    title={t("참여자 초대")}
                  >
                    <UserPlus size={17} aria-hidden="true" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setPanel("settings")}
                  aria-label={t("채널 설정")}
                  title={t("방 설정")}
                >
                  <Settings size={16} aria-hidden="true" />
                </button>
              </div>
            )}
          </div>
          {showRoomMembers && <h2>{t("방 참여자")}</h2>}
          {members.length > 0 && (
            <Members room={room} participants={members} compact call={call} />
          )}
          {room.map && <p>{t(mapName(room.game, room.map))}</p>}
          {session && !import.meta.env.DEV && (
            <Link to="/screens/friend-requests" className="cr-friend-request">
              <UserPlus size={17} aria-hidden="true" />
              {t("친구 요청")}
            </Link>
          )}
        </aside>
        {dock}
      </div>
      <section className="cr-main">
        <header>
          <div className="cr-room-heading" data-live={!preview}>
            <h1>{room.name}</h1>
            {host && session ? (
              <button
                type="button"
                className="cr-manage"
                aria-label={t("참여자 관리")}
                aria-description={
                  room.participants.length +
                  (room.capacity === null ? "" : " / " + room.capacity) +
                  t("명")
                }
                aria-haspopup="dialog"
                title={t("참여자 관리")}
                onClick={() => setPanel("members")}
              >
                <Users size={17} aria-hidden="true" />
                <Count room={room} />
                <ChevronDown size={14} aria-hidden="true" />
              </button>
            ) : (
              <small>
                <Users size={17} aria-hidden="true" />
                <Count room={room} />
              </small>
            )}
            <RoomGame session={session} room={room} />
          </div>
          {canInvite && (
            <HostInvite
              compact
              key={room.invite!.code}
              session={session}
              invite={room.invite!}
            />
          )}
          <div className="cr-room-actions">
            <div className="cr-tools" data-live={!preview}>
              {session && <AgentButton />}
              {canEditConsent && (
                <button
                  type="button"
                  aria-label={t("내 목소리")}
                  aria-description={cloneLabel && t(cloneLabel)}
                  title={
                    cloneLabel
                      ? t("내 목소리 ·") + " " + t(cloneLabel)
                      : t("내 목소리")
                  }
                  aria-haspopup="dialog"
                  onClick={() => setPanel("voice")}
                >
                  <Speech size={20} aria-hidden="true" />
                  {cloneLabel && <span>{t(cloneLabel)}</span>}
                </button>
              )}
              <button
                type="button"
                disabled={!call.live || !preview}
                aria-label={t("자막 표시")}
                title={
                  !preview
                    ? t("자막 준비 중")
                    : call.live
                      ? t("자막 표시")
                      : t("통화 시작 후 자막 표시")
                }
                aria-pressed={call.captions}
                onClick={() => change({ captions: !call.captions })}
              >
                <Captions size={20} aria-hidden="true" />
              </button>
              <button
                type="button"
                disabled
                aria-label={t("방 채팅")}
                title={t("방 채팅 준비 중")}
              >
                <MessageSquare size={19} aria-hidden="true" />
              </button>
              {session ? (
                <RoomTermsStatus
                  session={session}
                  editing={panel === "glossary"}
                  open={() => setPanel("glossary")}
                />
              ) : (
                <button
                  type="button"
                  disabled
                  aria-label={t("용어집")}
                  title={t("용어집")}
                >
                  <BookOpen size={19} aria-hidden="true" />
                </button>
              )}
            </div>
            {canInvite && (!alone || call.live) && (
              <button type="button" className="cr-dark" onClick={invite}>
                <UserPlus size={18} aria-hidden="true" />
                {t("초대")}
              </button>
            )}
            {leave}
          </div>
        </header>
        {(enrollment !== "idle" || cloneOn) && (
          <small className="cr-voice-mobile">
            {cloneLabel && t(cloneLabel)}
          </small>
        )}
        {!preview && <RoomStatusBanner />}
        {alerts}
        {members.length > 0 && (
          <Members room={room} participants={members} call={call} />
        )}
        {!preview && <RoomShares room={room} />}
        {preview ? (
          <CallDemo call={call} change={change} room={room}>
            {waiting}
          </CallDemo>
        ) : (
          <section className="cr-captions" aria-label={t("음성 통화")}>
            <div className="cr-interpretation">
              <h2>
                <AudioLines size={21} aria-hidden="true" />
                {t("실시간 통역")}
              </h2>
              <small>
                {turningOn
                  ? t("통역 켜는 중")
                  : (interpretation?.label ??
                    (translate ? t("통역 대기") : t("통역 꺼짐")))}
              </small>
              <div className="cr-listening">
                <div
                  className="cr-switch"
                  role="group"
                  aria-label={t("듣기 모드")}
                >
                  <button
                    type="button"
                    aria-pressed={!translate}
                    disabled={!voice}
                    onClick={() => change({ translate: false })}
                  >
                    {t("원음")}
                  </button>
                  <button
                    type="button"
                    aria-pressed={translate}
                    disabled={!voice}
                    onClick={() => change({ translate: true })}
                  >
                    {t("번역음")}
                  </button>
                </div>
                <button
                  type="button"
                  title={t("통역 언어 바꾸기")}
                  aria-label={t("듣기 · {0}", languages[room.listenLang])}
                  aria-haspopup="dialog"
                  onClick={() => setPanel("language")}
                >
                  <Languages size={18} aria-hidden="true" />
                  {t(languages[room.listenLang])}
                  <ChevronDown size={14} aria-hidden="true" />
                </button>
              </div>
            </div>
            {voice && interpretation ? (
              <RoomVoice
                message={t(interpretation.message)}
                call={voice}
                error={voiceError}
                interpretationOn={translate}
              />
            ) : (
              waiting
            )}
            <CallStatusRetry />
          </section>
        )}
        {demoBar}
      </section>
      {modal}
    </main>
  );
}
