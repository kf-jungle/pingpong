import { useState, type ReactNode } from "react";
import {
  Bot,
  Headphones,
  HeadphoneOff,
  Mic,
  MicOff,
  MonitorUp,
  Languages,
  Settings,
  AudioLines,
} from "lucide-react";
import { Link } from "react-router";
import { RoomDialog } from "./RoomDialog";
import { Avatar } from "../../shared/Avatar";
import { gameName, languages } from "./roomApi";
import type { Room } from "./useRoom";

export type DemoState = {
  live: boolean;
  mic: boolean;
  listen: boolean;
  translate: boolean;
  original: boolean;
  captions: boolean;
};
/** 시연과 실제 통화를 같은 목록과 제어 버튼으로 보여 준다. */
export type CallView = DemoState & {
  demo: boolean;
  /** 통화 제어 위에 보여 줄 연결 상태 */
  status: string;
  speaking: string[];
  /** 통화에 연결된 참여자 */
  present: string[];
};
type Controls = {
  call: CallView;
  change: (update: Partial<DemoState>) => void;
};

// 서버가 아바타를 제공하기 전까지 참여자 ID에 따라 같은 아이콘을 유지한다.
const faces = [
  "yu",
  "haru",
  "alex",
  "mia",
  "ken",
  "seo",
  "min",
  "zoe",
] as const;
export function RoomAvatar({ room, id }: { room: Room; id: string }) {
  const face =
    id === room.hostId
      ? "me"
      : faces[
          Array.from(id).reduce((sum, char) => sum + char.charCodeAt(0), 0) %
            faces.length
        ];
  return <Avatar id={face} />;
}

export function CallDock({
  room,
  call,
  change,
  exit,
}: Controls & { room: Room; exit: ReactNode }) {
  const me = room.participants.find((p) => p.id === room.myId);
  const [speaker] = call.speaking;
  const controls = [
    { key: "mic", label: "마이크", Icon: call.mic ? Mic : MicOff },
    {
      key: "listen",
      label: "듣기",
      Icon: call.listen ? Headphones : HeadphoneOff,
    },
    { key: "translate", label: "통역", Icon: Languages },
  ] as const;
  return (
    <section className="cr-dock" aria-label="통화 제어">
      <div className="cr-actions">
        {speaker ? (
          <RoomAvatar room={room} id={speaker} />
        ) : (
          <AudioLines size={21} aria-hidden="true" />
        )}
        <div>
          <b>{call.status}</b>
          <small>{room.name}</small>
        </div>
        {exit}
      </div>
      <div className="cr-controls">
        {controls.map(({ key, label, Icon }) => {
          const ready = call.demo || key === "mic";
          return (
            <button
              key={key}
              type="button"
              disabled={!call.live || !ready}
              aria-label={label}
              title={
                !ready
                  ? label + " 조절 준비 중"
                  : call.live
                    ? label + (call[key] ? " 끄기" : " 켜기")
                    : "통화 시작 후 " + label + " 조절"
              }
              aria-pressed={call[key]}
              onClick={() => change({ [key]: !call[key] })}
            >
              <Icon size={19} aria-hidden="true" />
            </button>
          );
        })}
        <button
          type="button"
          disabled
          aria-label="화면 공유"
          title="화면 공유 준비 중"
        >
          <MonitorUp size={19} aria-hidden="true" />
        </button>
      </div>
      {me && (
        <div className="cr-profile">
          <RoomAvatar room={room} id={me.id} />
          <div>
            <b>{me.nickname}</b>
            <small>
              {gameName(room.game)} · {languages[room.speakLang]}
            </small>
          </div>
          <button type="button" disabled aria-label="설정" title="설정 준비 중">
            <Settings size={19} aria-hidden="true" />
          </button>
        </div>
      )}
    </section>
  );
}

export function DeviceCheck({
  close,
  start,
}: {
  close: () => void;
  start: () => void;
}) {
  const [mic, setMic] = useState(false);
  const [speaker, setSpeaker] = useState(false);
  return (
    <RoomDialog title="마이크·스피커 점검" close={close}>
      <p>실제 기기 접근이나 음성 전송 없이 점검과 통화 과정을 시연해요.</p>
      <button type="button" aria-pressed={mic} onClick={() => setMic(!mic)}>
        <Mic size={18} aria-hidden="true" />
        마이크 {mic ? "점검 완료" : "점검"}
      </button>
      <button
        type="button"
        aria-pressed={speaker}
        onClick={() => setSpeaker(!speaker)}
      >
        <Headphones size={18} aria-hidden="true" />
        스피커 {speaker ? "점검 완료" : "점검"}
      </button>
      <footer className="cr-actions">
        <button type="button" onClick={close}>
          취소
        </button>
        <button
          type="button"
          disabled={!mic || !speaker}
          className="cr-primary"
          onClick={start}
        >
          통화 시작 (시연)
        </button>
      </footer>
    </RoomDialog>
  );
}

const lines = [
  { time: "21:03", text: "다리 건너서 오른쪽으로 갈게요." },
  {
    time: "21:03",
    text: "뒤에서 차 소리가 들려요.",
    source: "I hear a car behind us.",
  },
  { time: "21:04", text: "집 안에서 잠깐 기다려요." },
  {
    time: "21:04",
    text: "알겠어요. 계단을 보고 있을게요.",
    source: "Got it. I’ll watch the stairs.",
  },
];
export function CallDemo({
  call,
  change,
  room,
  children,
}: Controls & { room: Room; children: ReactNode }) {
  const original = call.original || !call.translate;
  return (
    <section className="cr-captions">
      {call.captions && (
        <div className="cr-actions">
          <h2>실시간 통역</h2>
          <div className="cr-switch" role="group" aria-label="자막">
            <button
              type="button"
              disabled={!call.live}
              aria-pressed={original}
              onClick={() => change({ original: true })}
            >
              원문
            </button>
            <button
              type="button"
              aria-pressed={!original}
              disabled={!call.live || !call.translate}
              onClick={() => change({ original: false })}
            >
              번역문
            </button>
          </div>
          <span>
            <Languages size={18} aria-hidden="true" />
            {call.live ? "한국어 예시" : languages[room.listenLang]}
          </span>
        </div>
      )}
      {!call.live ? (
        children
      ) : (
        <>
          <small role="status">
            시연 예시 · 마이크 {call.mic ? "켜짐" : "꺼짐"} · 듣기{" "}
            {call.listen ? "켜짐" : "꺼짐"} ·{" "}
            {call.translate ? "통역 켜짐" : "통역 꺼짐 · 원음만 듣기"}
          </small>
          {call.captions && (
            <ol>
              {lines.map((line, index) => (
                <li key={index}>
                  <Avatar id={line.source ? "alex" : "me"} />
                  <div>
                    <b>{line.source ? "Alex" : "도윤"}</b>{" "}
                    <small>{line.time}</small>
                    {line.source && !original && (
                      <span className="cr-tag">EN → KO</span>
                    )}
                    <p>{original && line.source ? line.source : line.text}</p>
                    {line.source && !original && (
                      <small lang="en">{line.source}</small>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          )}
          <footer className="cr-actions">
            <small>대화 기록 꺼짐</small>
            <button
              type="button"
              disabled
              aria-label="PingPong AI"
              title="PingPong AI 준비 중"
            >
              <Bot size={24} aria-hidden="true" />
            </button>
          </footer>
        </>
      )}
    </section>
  );
}

export function ExitDialog({
  room,
  panel,
  close,
  confirm,
  preview,
}: {
  room: Room;
  panel: "exit" | "ended" | "result";
  close: () => void;
  confirm: () => void;
  preview: boolean;
}) {
  const host = room.myId === room.hostId;
  if (panel === "exit")
    return (
      <RoomDialog
        title={
          host ? "방을 종료하고 퇴장할까요?" : room.name + "에서 퇴장할까요?"
        }
        close={close}
      >
        <p>
          {host
            ? "모든 참여자의 통화가 끝나요. 기존 초대 링크와 코드도 사용할 수 없어요."
            : "내 통화만 종료돼요. 다른 참여자들은 계속 대화할 수 있어요."}
        </p>
        <small>정책 검토용 시연이에요. 실제 방과 초대 정보는 유지돼요.</small>
        <footer className="cr-actions">
          <button type="button" onClick={close}>
            취소
          </button>
          <button type="button" className="cr-destructive" onClick={confirm}>
            {host ? "방 종료 후 퇴장" : "퇴장"} (시연)
          </button>
        </footer>
      </RoomDialog>
    );
  return (
    <RoomDialog
      title={
        panel === "ended"
          ? "방장이 방을 종료했어요"
          : host
            ? "방을 종료하고 퇴장했어요"
            : "방에서 퇴장했어요"
      }
      close={close}
    >
      <p>
        {panel === "ended" || host
          ? room.name +
            "의 통화가 끝났어요. 이전 초대 링크와 코드는 만료됐어요."
          : "내 통화만 끝났어요. 다른 참여자들은 계속 대화할 수 있어요."}
      </p>
      <b>시연 결과예요. 실제 방과 초대 정보는 변경되지 않았어요.</b>
      {preview && (
        <Link className="cr-primary" to="/screens/code">
          다른 초대 코드 입력
        </Link>
      )}
      <Link to="/screens/home" onClick={close}>
        홈으로 이동
      </Link>
      <button type="button" onClick={close}>
        시연에서 돌아가기
      </button>
    </RoomDialog>
  );
}
