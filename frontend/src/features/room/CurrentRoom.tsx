import { createPortal } from "react-dom";
import { useCallback, useRef, useState } from "react";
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
  MessageSquare,
  Mic,
  MicOff,
  PhoneOff,
  Clock3,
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

import type { RoomDetail } from "./roomSchemas";
import { useRoom, roomKey, type Room } from "./useRoom";
import { RoomConsentSettings } from "../settings/RoomConsentSettings";
import { RoomDialog } from "./RoomDialog";
import { RoomGlossary } from "../glossary/RoomGlossary";
import { RoomMovePreview } from "./RoomMovePreview";
import {
  CallDemo,
  RoomAvatar,
  CallDock,
  DeviceCheck,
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
  const queryKey = roomKey(session);
  // 홈을 거쳐 돌아와도 같은 참여자의 발급 요청이 끝날 때까지 기다린다.
  const mutationKey = [...queryKey, "issue-code"];
  const issuing = useIsMutating({ mutationKey }) > 0;
  const issue = useMutation({
    mutationKey,
    networkMode: "always",
    retry: false,
    mutationFn: () => {
      requireRoomConnection();
      return issueCode(session);
    },
    onSettled: async (code, error) => {
      if (error instanceof ApiError && error.status === 0) return;
      // 발급 전에 시작한 조회가 새 코드를 덮어쓰지 않도록 한다.
      await client.cancelQueries({ queryKey });
      // 응답 유실이나 408 이후에는 재조회가 보류돼도 만료됐을 수 있는 코드를 숨긴다.
      const rejected =
        error instanceof ApiError &&
        error.status >= 400 &&
        error.status < 500 &&
        error.status !== 408;
      if (!rejected) {
        client.setQueryData<RoomDetail>(queryKey, (room) =>
          room?.invite
            ? { ...room, invite: { ...room.invite, roomCode: code ?? null } }
            : room,
        );
      }
      if (code === undefined || !client.getQueryData(queryKey)) {
        await client.invalidateQueries({ queryKey });
      }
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
      {issue.isError && <p role="alert">{roomError(issue.error)}</p>}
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
  const client = useQueryClient();
  const navigate = useNavigate();
  const { query } = useRoom(session);
  const error = query.error;
  const accessLost =
    error instanceof ApiError &&
    ((error.status === 401 && error.code === "ROOM_TOKEN_INVALID") ||
      (error.status === 403 && error.code === "FORBIDDEN") ||
      (error.status === 404 && error.code === "NOT_FOUND"));

  function reenter() {
    // 재조회가 시작됐거나 같은 참여자의 세션이 갱신됐다면 이전 실패를 적용하지 않는다.
    const latest = client.getQueryState(roomKey(session));
    const current = useSession.getState().current;
    if (
      latest?.fetchStatus !== "idle" ||
      latest.error !== error ||
      current?.roomId !== session.roomId ||
      current.participantId !== session.participantId ||
      current.roomToken !== session.roomToken
    )
      return;
    useSession.setState({ current: null });
    void navigate("/screens/code", { replace: true });
  }
  if (query.isPending || query.isError)
    return (
      <section
        className={home ? "cr-ui cr-feedback" : "cr-ui cr-lobby cr-feedback"}
      >
        {query.isPending ? (
          <p role="status">참여자를 확인하고 있어요.</p>
        ) : (
          <>
            <p role="alert">
              {accessLost
                ? "방이 종료됐거나 입장 권한이 만료됐어요. 다시 확인하거나 새 초대 코드를 입력해 주세요."
                : roomError(error)}
            </p>
            <button
              type="button"
              className="cr-primary"
              disabled={query.isFetching}
              onClick={() => void query.refetch()}
            >
              다시 확인
            </button>
            {accessLost && (
              <button
                type="button"
                disabled={query.fetchStatus !== "idle"}
                onClick={reenter}
              >
                초대 코드 입력
              </button>
            )}
          </>
        )}
      </section>
    );
  return (
    <RoomView
      key={session.roomId + ":" + session.participantId}
      room={query.data}
      session={session}
      home={home}
    />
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
  call: DemoState;
}) {
  const speaker =
    call.live && room.participants.find((p) => p.id !== room.myId);
  return (
    <ul className={compact ? "cr-list" : "cr-members"} aria-label="참여자">
      {room.participants.map((person) => {
        const host = person.id === room.hostId;
        const talking = speaker && speaker.id === person.id;
        const self = person.id === room.myId;
        const listening = self && !call.listen ? "듣기 꺼짐" : "듣는 중";
        const mic = !self ? (
          <Mic size={16} aria-hidden="true" />
        ) : !call.mic ? (
          <MicOff size={16} role="img" aria-label="마이크 꺼짐" />
        ) : (
          <Mic size={16} role="img" aria-label="마이크 켜짐" />
        );
        return (
          <li key={person.id} className={talking ? "cr-speaking" : undefined}>
            <RoomAvatar room={room} id={person.id} />
            <div>
              <b>{person.nickname}</b>
              {self && <small> 나</small>}
              {compact ? (
                host && <small> · 방장</small>
              ) : (
                <small className="cr-state">
                  {person.speakLang.toUpperCase()}
                  <span>
                    {call.live
                      ? talking
                        ? "말하는 중"
                        : listening
                      : host
                        ? "방장"
                        : "참여자"}
                  </span>
                </small>
              )}
            </div>
            {talking && (
              <AudioLines size={compact ? 16 : 23} aria-hidden="true" />
            )}
            {compact ? (
              <small>{person.speakLang.toUpperCase()}</small>
            ) : (
              !talking && call.live && mic
            )}
          </li>
        );
      })}
    </ul>
  );
}

// 시연 설정만 현재 탭의 세션 수명 동안 유지한다. 미리보기는 별도 상태를 사용한다.
const demos = new WeakMap<RoomSession, DemoState>();
type Panel =
  | "glossary"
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
  preview,
}: {
  room: Room;
  home: boolean;
  session?: RoomSession;
  preview?: { toggleRole: () => void; toggleHome: () => void };
}) {
  const [panel, setPanel] = useState<Panel | null>(null);
  const [expanded, setExpanded] = useState(
    () => !window.matchMedia?.("(max-width: 720px)").matches,
  );
  const current = useSession((s) => s.current);
  // 동의 설정이 바뀌어도 입장 당시 세션을 같은 통화의 키로 유지한다.
  const callKey =
    current && session === current
      ? (current.entry?.session ?? session)
      : session;
  const [call, setCall] = useState<DemoState>(
    () =>
      (callKey && demos.get(callKey)) ?? {
        live: false,
        mic: false,
        listen: true,
        translate: true,
        original: false,
        captions: true,
      },
  );
  function change(update: Partial<DemoState>) {
    const next = { ...call, ...update };
    if (callKey) demos.set(callKey, next);
    setCall(next);
  }
  const host = room.hostId === room.myId;
  const alone = host && room.participants.length === 1;
  const consentEntry = useRoomConsentEntry("room");
  const canEditConsent = !!session && session === current && !!consentEntry;
  const canInvite = host && !!room.invite && !!session;
  const visibility = room.visibility === "private" ? "비공개" : "공개";
  const close = () => setPanel(null);
  const invite = () => setPanel("invite");
  const exit = (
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
    panel === "glossary" ? (
      session && (
        <RoomDialog title="방 용어집" close={close}>
          <RoomGlossary session={session} speakLang={room.speakLang} />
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
  const dock = <CallDock room={room} call={call} change={change} exit={exit} />;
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
          {call.live
            ? "홈에서도 모의 통화가 이어져요."
            : "음성 연결 대기 중이에요."}{" "}
          {preview
            ? "방 이동 시연 중에도 현재 방에 계속 참여해요."
            : "다른 방에 가려면 먼저 퇴장해 주세요."}
        </p>
        <div className="cr-card">
          <span className="cr-tag">{host ? "방장" : "참여자"}</span>
          <h3>{room.name}</h3>
          <p>
            {gameName(room.game)} · {visibility} · <Count room={room} />
          </p>
          <div className="cr-avatars">
            {room.participants.map((p) => (
              <span key={p.id} className="cr-avatar" title={p.nickname}>
                {Array.from(p.nickname)[0]}
              </span>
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
            {exit}
          </div>
          <small>통화와 퇴장은 시연용이에요. 실제 방은 유지돼요.</small>
        </div>
        {modal}
      </section>
    );
  const brand = (
    <>
      <img src="/pingpong.svg" width="34" height="34" alt="" />
      <span>홈</span>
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
            <Link
              className="cr-brand"
              to="/screens/home"
              aria-label="PingPong 홈"
              title="홈으로 이동"
            >
              {brand}
            </Link>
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
        <aside id="cr-details" aria-label="파티 정보" hidden={!expanded}>
          <h2>임시방 · {gameName(room.game)}</h2>
          <div className="cr-channel">
            <Clock3 size={18} aria-hidden="true" />
            <b>{room.name}</b>
            <small>
              <Count room={room} />
            </small>
          </div>
          <p>
            {visibility}
            {room.visibility === "private" && " · 초대만"}
            {room.map && " · " + room.map}
          </p>
          <h2>
            <AudioLines size={16} aria-hidden="true" />
            참여자
          </h2>
          <Members room={room} compact call={call} />
          <h2>
            <Languages size={16} aria-hidden="true" />내 언어
          </h2>
          <p>말하기 · {languages[room.speakLang]}</p>
          <p>듣기 · {languages[room.listenLang]}</p>
        </aside>
        {dock}
      </div>
      <section className="cr-main">
        <header>
          <h1>{room.name}</h1>
          <small>
            <Users size={17} aria-hidden="true" />
            <Count room={room} />
          </small>
          <small>
            <Gamepad2 size={18} aria-hidden="true" />
            {gameName(room.game)}
          </small>
          <div className="cr-tools">
            <button
              type="button"
              disabled={!canEditConsent}
              aria-label={canEditConsent ? "대화 기록 동의 설정" : "대화 기록"}
              title={
                canEditConsent ? "대화 기록 동의 설정" : "대화 기록 준비 중"
              }
              onClick={() => setPanel("consent")}
            >
              <CircleDot size={19} aria-hidden="true" />
            </button>
            <button
              type="button"
              disabled={!call.live}
              aria-label="자막 표시"
              title={call.live ? "자막 표시" : "통화 시작 후 자막 표시"}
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
        </header>
        <Members room={room} call={call} />
        <CallDemo call={call} change={change} room={room}>
          <div className="cr-empty">
            <h2>
              {room.name}
              {alone ? " · 방을 만들었어요" : "에 입장했어요"}
            </h2>
            <p>
              {alone && canInvite
                ? "링크나 코드로 함께할 사람을 초대하세요."
                : "음성 통화는 아직 연결되지 않았어요."}
            </p>
            <div className="cr-actions">
              {alone && canInvite && (
                <button type="button" className="cr-dark" onClick={invite}>
                  <UserPlus size={18} aria-hidden="true" />
                  참여자 초대
                </button>
              )}
              <button type="button" onClick={() => setPanel("devices")}>
                기기 점검 후 통화하기
              </button>
            </div>
            <small>기기 점검과 통화는 시연용이에요.</small>
          </div>
        </CallDemo>
        {demoBar}
      </section>
      {modal}
    </main>
  );
}
