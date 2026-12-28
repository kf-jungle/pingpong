import { createPortal } from "react-dom";
import { useCallback, useRef, useState, type Ref } from "react";
import { Link, useNavigate } from "react-router";
import {
  useIsMutating,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { ApiError } from "../../shared/api/client";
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
  AudioLines,
  UserPlus,
  Users,
  Gamepad2,
  Languages,
  PanelLeft,
  RotateCw,
} from "lucide-react";
import {
  gameName,
  issueCode,
  languages,
  requireRoomConnection,
  roomError,
  type RoomSession,
} from "./roomApi";
import "./currentRoom.css";

import {
  connectRoomSession,
  leaveRoomSession,
  refreshRoomSession,
  roomAccessError,
  updateRoomCode,
  useRoomSession,
} from "./roomSession";
import { useRoom, type Room } from "./useRoom";
import { RoomVoice as RoomVoiceSettings } from "../voice/RoomVoice";
import { RoomConsentSettings } from "../settings/RoomConsentSettings";
import { RoomAvatar } from "./RoomAvatar";
import { CallBar, CallStatusRetry } from "./RoomCallBar";
import { RoomDialog } from "./RoomDialog";
import { RoomGlossary } from "../glossary/RoomGlossary";
import { RoomMovePreview } from "./RoomMovePreview";
import { connectionLabels, interpretationLabels } from "../call/callLabels";
import type { CallState } from "../call/liveCall";
import { RoomStatusBanner } from "../call/RoomStatusBanner";
import {
  joinRoomCall,
  awaitingCallRestore,
  leaveRoomCall,
  setRoomInterpretationVolume,
  setRoomMicrophone,
  startRoomSound,
  useRoomCall,
} from "./roomCall";
import {
  CallDemo,
  CallDock,
  DeviceCheck,
  type CallView,
  type DemoState,
  ExitDialog,
} from "./RoomCallDemo";

function HostInvite({
  session,
  invite,
}: {
  session: RoomSession;
  invite: NonNullable<Room["invite"]>;
}) {
  const link = invite.url;
  const input = useRef<HTMLInputElement>(null);
  const [notice, setNotice] = useState("");
  const client = useQueryClient();

  // 다른 화면을 거쳐 돌아와도 같은 참여자의 발급 요청이 끝날 때까지 기다린다.
  const mutationKey = [
    "room",
    session.roomId,
    session.participantId,
    "issue-code",
  ];
  const issuing = useIsMutating({ mutationKey }) > 0;
  const issue = useMutation({
    mutationKey,
    networkMode: "always",
    retry: false,
    mutationFn: () => {
      requireRoomConnection();
      return issueCode(session);
    },
    onSettled: (code, error) => {
      const current = useSession.getState().current;
      if (
        current?.roomToken !== session.roomToken ||
        current.roomId !== session.roomId ||
        current.participantId !== session.participantId ||
        useRoomSession.getState().room?.hostParticipantId !==
          session.participantId
      )
        return;
      // 발급 권한과 방 참여 권한은 다르다. 발급을 반복하지 않고 방 정보만 확인한다.
      if (roomAccessError(error)) return refreshRoomSession();
      if (
        error instanceof ApiError &&
        (error.status === 0 ||
          (error.status >= 400 && error.status < 500 && error.status !== 408))
      )
        return;
      updateRoomCode(code ?? null);
    },
    gcTime: 0,
  });

  const digits = useRef<HTMLElement>(null);
  const code = issuing ? null : invite.code;
  async function copy(value: string, kind: "링크" | "코드") {
    if (kind === "코드" && client.isMutating({ mutationKey })) return;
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
  return (
    <section className="cr-invite">
      <b>초대 링크</b>
      <div className="cr-share">
        <input
          ref={input}
          aria-label="초대 링크"
          value={link}
          readOnly
          onFocus={(e) => e.currentTarget.select()}
        />
        <button
          className="cr-primary"
          type="button"
          onClick={() => void copy(link, "링크")}
        >
          초대 링크 복사
        </button>
      </div>
      <div className="cr-actions">
        <b>초대 코드</b>
        <button
          type="button"
          className="cr-issue"
          disabled={issuing}
          onClick={() => {
            if (client.isMutating({ mutationKey })) return;
            setNotice("");
            issue.mutate();
          }}
        >
          <RotateCw size={16} aria-hidden="true" />
          {invite.code ? "코드 재발급" : "코드 발급"}
        </button>
      </div>{" "}
      <div className="cr-share">
        <strong ref={digits} data-room-code="" aria-live="polite">
          {issuing ? "확인 중…" : (code ?? "숫자 6자리")}
        </strong>
        {code && (
          <button
            type="button"
            aria-label="초대 코드 복사"
            onClick={() => void copy(code, "코드")}
          >
            초대 코드 복사
          </button>
        )}
      </div>
      {notice && <small role="status">{notice}</small>}
      {issue.isError && (
        <p role="alert">
          {roomAccessError(issue.error)
            ? "초대 코드를 발급하지 못했어요. 다시 시도해 주세요."
            : roomError(issue.error)}
        </p>
      )}
      <small>
        재발급하면 이전 숫자 코드만 만료돼요. 초대 링크는 그대로 쓸 수 있어요.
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
                ? "방장이 회원님을 내보냈어요."
                : accessLost
                  ? "방이 종료됐거나 입장 권한이 만료됐어요. 새 초대 코드를 입력해 주세요."
                  : "방 정보를 불러오지 못했어요."}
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
                다시 확인
              </button>
            )}
            {accessLost && (
              <button type="button" onClick={reenter}>
                초대 코드 입력
              </button>
            )}
          </>
        ) : connectionState === "reconnecting" ? (
          <RoomStatusBanner />
        ) : (
          <p role="status">참여자를 확인하고 있어요.</p>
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

function Count({ room }: { room: Room }) {
  return (
    <>
      {room.participants.length} / {room.capacity}명
    </>
  );
}

function Members({
  room,
  compact,
  call,
}: {
  room: Room;
  compact?: boolean;
  call: CallView;
}) {
  return (
    <ul className={compact ? "cr-list" : "cr-members"} aria-label="참여자">
      {room.participants.map((person) => {
        const host = person.id === room.hostId;
        const talking = call.speaking.includes(person.id);
        const self = person.id === room.myId;
        const listening = !call.present.includes(person.id)
          ? "통화 연결 전"
          : self && !call.listen
            ? "듣기 꺼짐"
            : "듣는 중";
        // 상대의 마이크가 켜져 있는지는 아직 받지 않으므로 실제 통화에서는 보여 주지 않는다.
        const mic = !self ? (
          <Mic size={16} aria-hidden="true" />
        ) : !call.mic ? (
          <MicOff size={16} role="img" aria-label="마이크 꺼짐" />
        ) : (
          <Mic size={16} role="img" aria-label="마이크 켜짐" />
        );
        return (
          <li key={person.id} className={talking ? "cr-speaking" : undefined}>
            <RoomAvatar nickname={person.nickname} />
            <div>
              <b>{person.nickname}</b>
              {self && <small> 나</small>}
              {host && (
                <Crown
                  className="cr-host"
                  size={15}
                  role="img"
                  aria-label="방장"
                />
              )}
              {!compact && (
                <small className="cr-state">
                  {person.speakLang.toUpperCase()}
                  <span>
                    {call.live
                      ? talking
                        ? "말하는 중"
                        : listening
                      : "연결 대기"}
                  </span>
                </small>
              )}
            </div>
            {talking && (
              <AudioLines size={compact ? 16 : 23} aria-hidden="true" />
            )}
            {!talking && call.live && (self || (!compact && call.demo)) && mic}
            {compact && <small>{person.speakLang.toUpperCase()}</small>}
          </li>
        );
      })}
    </ul>
  );
}

function interpretationStatus(call: CallState | null, connecting: boolean) {
  if (!call) return connecting ? "연결 중" : "연결 대기";
  if (call.connection !== "connected") return connectionLabels[call.connection];
  if (call.soundBlocked) return "소리 차단됨";
  return {
    ok: "통역 켜짐",
    preparing: "준비 중",
    failed: "원음 전환",
    off: "원음",
  }[call.interpretation];
}

function RoomVoice({
  call,
  error,
  interpretationOn,
  volumeRef,
}: {
  volumeRef: Ref<HTMLInputElement>;
  call: CallState;
  error: string;
  interpretationOn: boolean;
}) {
  const volume = useRoomCall((s) => s.interpretationVolume);
  const reconnecting = call.connection !== "connected";
  const alone = Object.keys(call.volumes).length === 0;
  return (
    <div className="cr-empty">
      <h2>
        {reconnecting ? "통화에 다시 연결하고 있어요" : "통화에 연결됐어요"}
      </h2>
      <p role="status">
        {reconnecting
          ? "연결될 때까지 목소리가 들리지 않을 수 있어요."
          : call.soundBlocked
            ? "브라우저가 소리를 막고 있어요. ‘소리 켜기’를 눌러 주세요."
            : alone
              ? "다른 참여자가 통화에 연결하면 목소리가 들려요."
              : interpretationLabels[call.interpretation]}
      </p>
      {error && <p role="alert">{error}</p>}
      {interpretationOn && (
        <div className="cr-volume">
          <label htmlFor="interpretation-volume">통역 음량</label>
          <input
            type="range"
            min={0}
            max={200}
            step={5}
            value={volume}
            id="interpretation-volume"
            ref={volumeRef}
            aria-valuetext={volume + "%"}
            onChange={(event) =>
              setRoomInterpretationVolume(event.currentTarget.valueAsNumber)
            }
          />
          <output htmlFor="interpretation-volume">{volume}%</output>
        </div>
      )}
      <div className="cr-actions">
        {call.soundBlocked && (
          <button type="button" className="cr-dark" onClick={startRoomSound}>
            소리 켜기
          </button>
        )}
        {!call.micOn && (
          <button
            type="button"
            className="cr-primary"
            onClick={() => void setRoomMicrophone(true)}
          >
            <MicOff size={18} aria-hidden="true" />
            마이크 켜기
          </button>
        )}
      </div>
    </div>
  );
}

type Panel =
  | "settings"
  | "glossary"
  | "voice"
  | "consent"
  | "invite"
  | "devices"
  | "exit"
  | "ended"
  | "result"
  | "create"
  | "join";
function RoomView({
  room,
  home,
  session,
  preview: previewControls,
}: {
  room: Room;
  home: boolean;
  session?: RoomSession;
  preview?: { toggleRole: () => void; toggleHome: () => void };
}) {
  const preview = import.meta.env.DEV ? previewControls : undefined;
  const volumeRef = useRef<HTMLInputElement>(null);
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
  const { call: voice, connecting, error: voiceError } = useRoomCall();
  const other = room.participants.find((p) => p.id !== room.myId);
  const call: CallView = preview
    ? {
        ...demo,
        demo: true,
        status: demo.live ? "음성 연결됨 · 시연" : "음성 연결 대기",
        speaking: demo.live && other ? [other.id] : [],
        present: room.participants.map((p) => p.id),
      }
    : {
        demo: false,
        live: !!voice,
        mic: !!voice?.micOn,
        listen: !voice?.soundBlocked,
        translate: room.interpretationOn,
        original: false,
        captions: false,
        status: voice
          ? "음성 " + connectionLabels[voice.connection]
          : connecting
            ? "음성 연결 중"
            : "음성 연결 대기",
        speaking: voice?.speaking ?? [],
        present: voice ? [room.myId, ...Object.keys(voice.volumes)] : [],
      };
  function change(update: Partial<DemoState>) {
    if (preview) setDemo({ ...demo, ...update });
    else if (update.mic !== undefined) void setRoomMicrophone(update.mic);
  }
  const leaving = useRoomSession((s) => s.leaving);
  const leaveError = useRoomSession((s) => s.leaveError);
  const host = room.hostId === room.myId;
  const alone = host && room.participants.length === 1;
  const consentEntry = useRoomConsentEntry("room");
  const cloneOn = useRoomSession(
    (s) => s.mySettings?.voiceCloneOn && s.voiceCloneStatus?.state !== "failed",
  );
  const cloneLabel = consentEntry?.consent.voiceEnrollment
    ? cloneOn
      ? "복제 켜짐"
      : "복제 꺼짐"
    : undefined;
  const canEditConsent = !!session && session === current && !!consentEntry;
  const canInvite = host && !!room.invite && !!session;
  const visibility = room.visibility === "private" ? "비공개" : "공개";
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
      {leaving ? "나가는 중…" : "방 나가기"}
    </button>
  );
  const exit =
    !preview && (voice || connecting) ? (
      <button
        type="button"
        className="cr-danger"
        title="통화 나가기"
        aria-label="통화 나가기"
        disabled={restoring}
        onClick={leaveRoomCall}
      >
        <PhoneOff size={18} aria-hidden="true" />
        <span>통화 나가기</span>
      </button>
    ) : (
      preview && (
        <button
          type="button"
          className="cr-danger"
          title={host ? "방 종료" : "퇴장"}
          aria-label={host ? "방 종료" : "퇴장"}
          onClick={() => setPanel("exit")}
        >
          <PhoneOff size={18} aria-hidden="true" />
          <span>{host ? "방 종료" : "퇴장"}</span>
        </button>
      )
    );
  const demoBar = preview && (
    <div className="cr-preview">
      <strong>임시방 시연</strong>
      <button type="button" onClick={preview.toggleRole}>
        {host ? "참여자로 보기" : "방장으로 보기"}
      </button>
      {!host && (
        <button type="button" onClick={() => setPanel("ended")}>
          방 종료 안내 시연
        </button>
      )}
      <button type="button" onClick={() => setPanel("create")}>
        새 방 만들기 시연
      </button>
      <button type="button" onClick={() => setPanel("join")}>
        다른 방 입장 시연
      </button>
      <Link to="/screens/home">시연 끝내기</Link>
    </div>
  );
  const modal =
    panel === "settings" ? (
      <RoomDialog title="방 설정" close={close}>
        {canEditConsent && (
          <>
            <button type="button" onClick={() => setPanel("voice")}>
              <Speech size={19} aria-hidden="true" />내 목소리
            </button>
            <button type="button" onClick={() => setPanel("consent")}>
              <CircleDot size={19} aria-hidden="true" />
              대화 기록 동의 설정
            </button>
          </>
        )}
        <button type="button" onClick={() => setPanel("glossary")}>
          <BookOpen size={19} aria-hidden="true" />방 용어집
        </button>
        <small>
          듣기는 브라우저가 소리를 막았을 때만 켤 수 있어요. 화면 공유는 아직
          지원하지 않아요.
        </small>
      </RoomDialog>
    ) : panel === "glossary" ? (
      session && (
        <RoomDialog title="방 용어집" close={close}>
          <RoomGlossary session={session} speakLang={room.speakLang} />
        </RoomDialog>
      )
    ) : panel === "voice" ? (
      canEditConsent && (
        <RoomDialog title="내 목소리" close={close}>
          <RoomVoiceSettings />
          <Link to="/screens/voice-enroll">목소리 등록 및 샘플 관리</Link>
        </RoomDialog>
      )
    ) : panel === "consent" ? (
      canEditConsent && (
        <RoomDialog title="대화 기록 동의 설정" close={close}>
          <RoomConsentSettings target="room" />
        </RoomDialog>
      )
    ) : panel === "invite" && canInvite ? (
      <RoomDialog title="참여자 초대" close={close}>
        <p>
          {room.name} · 현재 <Count room={room} />
        </p>
        <HostInvite session={session} invite={room.invite!} />
      </RoomDialog>
    ) : panel === "exit" && session ? (
      <RoomDialog title="이 방에서 나갈까요?" close={close}>
        <p>
          내 통화도 함께 종료돼요.{" "}
          {host && "다른 참여자가 남아 있으면 방장을 넘겨요. "}
          마지막 참여자가 나가면 방과 초대 정보가 사라져요. 나가면 로그인
          화면으로 돌아가요.
        </p>
        {leaveError && <p role="alert">{leaveError}</p>}
        <footer className="cr-actions">
          <button type="button" onClick={close}>
            {leaving ? "닫기" : "취소"}
          </button>
          <button
            type="button"
            className="cr-destructive"
            disabled={leaving}
            onClick={() => void leaveRoomSession(session)}
          >
            {leaving ? "나가는 중…" : leaveError ? "다시 시도" : "나가기"}
          </button>
        </footer>
      </RoomDialog>
    ) : !import.meta.env.DEV ? null : panel === "devices" ? (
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
      room={room}
      call={call}
      change={change}
      exit={exit}
      online={!!preview || online}
      openSettings={session ? () => setPanel("settings") : undefined}
      restoreSound={voice?.soundBlocked ? startRoomSound : undefined}
      adjustVolume={
        !home && voice && room.interpretationOn
          ? () => volumeRef.current?.focus()
          : undefined
      }
    />
  );
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const findDock = useCallback(() => {
    setSlot(document.getElementById("temporary-room-dock"));
  }, []);
  if (home)
    return (
      <section
        ref={preview ? undefined : findDock}
        className="cr-ui cr-home"
        aria-label="참여 중인 임시방"
        onClick={(event) => event.stopPropagation()}
      >
        {slot && createPortal(<div className="cr-ui">{dock}</div>, slot)}
        {demoBar}
        <h2>참여 중인 임시방</h2>
        <p>
          {!call.live
            ? "음성 연결 대기 중이에요."
            : preview
              ? "홈에서도 모의 통화가 이어져요."
              : voice?.connection === "connected"
                ? "홈에서도 통화가 이어져요."
                : "통화에 다시 연결하고 있어요."}{" "}
          {preview
            ? "방 이동 시연 중에도 현재 방에 계속 참여해요."
            : "방으로 돌아가면 참여자와 통화 상태를 확인할 수 있어요."}
        </p>
        {!preview && voiceError && <p role="alert">{voiceError}</p>}
        {!preview && <CallStatusRetry />}
        {!preview && voice?.soundBlocked && (
          <button type="button" className="cr-dark" onClick={startRoomSound}>
            소리 켜기
          </button>
        )}
        <div className="cr-card">
          <span className="cr-tag">{host ? "방장" : "참여자"}</span>
          <h3>{room.name}</h3>
          <p>
            {gameName(room.game)} · {visibility} · <Count room={room} />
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
                방으로 돌아가기
              </button>
            ) : (
              <Link className="cr-primary" to="/rooms/current">
                방으로 돌아가기
              </Link>
            )}
            {canInvite && (
              <button type="button" onClick={invite}>
                추가 초대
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
                마이크
              </button>
            )}
            {exit}
            {leave}
          </div>
          <small>
            {preview
              ? "통화와 퇴장은 시연용이에요. 실제 방은 유지돼요."
              : "통화만 나가면 방에는 계속 참여해요."}
          </small>
        </div>
        {modal}
      </section>
    );
  const waiting = (
    <div className="cr-empty">
      <h2>
        {alone && canInvite
          ? "친구와 함께 통화해 보세요"
          : "통화를 시작해 보세요"}
      </h2>
      <p>
        {alone && canInvite
          ? "참여자를 초대하거나 먼저 통화를 시작하세요."
          : "음성 통화는 아직 연결되지 않았어요."}
      </p>
      {!preview && voiceError && <p role="alert">{voiceError}</p>}
      <div className="cr-actions">
        {alone && canInvite && (
          <button type="button" className="cr-dark" onClick={invite}>
            <UserPlus size={18} aria-hidden="true" />
            참여자 초대
          </button>
        )}
        {preview ? (
          <button type="button" onClick={() => setPanel("devices")}>
            기기 점검 후 통화하기
          </button>
        ) : (
          session && (
            <button
              type="button"
              className="cr-primary"
              disabled={connecting}
              onClick={() => void joinRoomCall(session, room)}
            >
              {connecting ? "연결하고 있어요" : "통화 연결"}
            </button>
          )
        )}
      </div>
      <small>
        {preview
          ? "기기 점검과 통화는 시연용이에요."
          : "마이크는 꺼진 채로 연결돼요."}
      </small>
    </div>
  );
  const brand = (
    <>
      <img src="/pingpong.svg" width="34" height="34" alt="PingPong" />
      <span>{gameName(room.game)}</span>
    </>
  );
  return (
    <main className="sc cr-ui cr-lobby">
      <div className="cr-rail">
        <header>
          {preview ? (
            <button
              className="cr-brand"
              type="button"
              onClick={preview.toggleHome}
              aria-label="홈으로 이동"
              title="홈으로 이동"
            >
              {brand}
            </button>
          ) : (
            <div className="cr-brand">{brand}</div>
          )}
          <button
            type="button"
            aria-label={expanded ? "사이드바 접기" : "사이드바 열기"}
            aria-expanded={expanded}
            aria-controls="cr-details"
            onClick={() => setExpanded(!expanded)}
          >
            <PanelLeft size={18} aria-hidden="true" />
          </button>
        </header>
        <aside id="cr-details" aria-label="임시방 정보" hidden={!expanded}>
          <h2>음성 채널</h2>
          <div className="cr-channel">
            <AudioLines size={18} aria-hidden="true" />
            <b>{room.name}</b>
            <small>임시방</small>
            <small>
              <Count room={room} />
            </small>
          </div>
          <Members room={room} compact call={call} />
          <p>
            {visibility}
            {room.visibility === "private" && " · 초대만"}
            {room.map && " · " + room.map}
          </p>
        </aside>
        {dock}
      </div>
      <section className="cr-main">
        <header>
          <div className="cr-room-heading">
            <h1>{room.name}</h1>
            <small>
              <Users size={17} aria-hidden="true" />
              <Count room={room} />
            </small>
            <small className="cr-game">
              <Gamepad2 size={18} aria-hidden="true" />
              {gameName(room.game)}
            </small>
          </div>
          <div className="cr-room-actions">
            <div className="cr-tools" data-live={!preview}>
              {canEditConsent && (
                <button
                  type="button"
                  aria-label="내 목소리"
                  aria-description={cloneLabel}
                  title={cloneLabel ? "내 목소리 · " + cloneLabel : "내 목소리"}
                  aria-haspopup="dialog"
                  onClick={() => setPanel("voice")}
                >
                  <Speech size={20} aria-hidden="true" />
                  {cloneLabel && <span>{cloneLabel}</span>}
                </button>
              )}
              <button
                type="button"
                disabled={!canEditConsent}
                aria-label={
                  canEditConsent ? "대화 기록 동의 설정" : "대화 기록"
                }
                title={
                  canEditConsent ? "대화 기록 동의 설정" : "대화 기록 준비 중"
                }
                onClick={() => setPanel("consent")}
              >
                <CircleDot size={19} aria-hidden="true" />
              </button>
              <button
                type="button"
                disabled={!call.live || !preview}
                aria-label="자막 표시"
                title={
                  !preview
                    ? "자막 준비 중"
                    : call.live
                      ? "자막 표시"
                      : "통화 시작 후 자막 표시"
                }
                aria-pressed={call.captions}
                onClick={() => change({ captions: !call.captions })}
              >
                <Captions size={20} aria-hidden="true" />
              </button>
              <button
                type="button"
                disabled
                aria-label="방 채팅"
                title="방 채팅 준비 중"
              >
                <MessageSquare size={19} aria-hidden="true" />
              </button>
              <button
                type="button"
                disabled={!session}
                aria-label="용어집"
                title="용어집"
                onClick={() => setPanel("glossary")}
              >
                <BookOpen size={19} aria-hidden="true" />
              </button>
            </div>
            {canInvite && (!alone || call.live) && (
              <button type="button" className="cr-dark" onClick={invite}>
                <UserPlus size={18} aria-hidden="true" />
                초대
              </button>
            )}
            {leave}
          </div>
        </header>
        {!preview && <RoomStatusBanner />}
        <Members room={room} call={call} />
        {preview ? (
          <CallDemo call={call} change={change} room={room}>
            {waiting}
          </CallDemo>
        ) : (
          <section className="cr-captions" aria-label="음성 통화">
            <div className="cr-interpretation">
              <h2>
                <AudioLines size={21} aria-hidden="true" />
                실시간 통역
              </h2>
              <small>{interpretationStatus(voice, connecting)}</small>
              <span>
                <Languages size={18} aria-hidden="true" />
                듣기 · {languages[room.listenLang]}
              </span>
            </div>
            {voice ? (
              <RoomVoice
                call={voice}
                volumeRef={volumeRef}
                error={voiceError}
                interpretationOn={room.interpretationOn}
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
