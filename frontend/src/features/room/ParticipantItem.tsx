import { useDisplay } from "../../shared/display/language";
import {
  createContext,
  useContext,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Volume2, VolumeX } from "lucide-react";
import { useMember } from "../account/account";
import { ReportDialog, type ReportTarget } from "../moderation/ReportDialog";
import { RoomAvatar } from "./RoomAvatar";
import { useSession } from "./session";
import {
  setRoomParticipantMuted,
  setRoomParticipantVolume,
  useRoomSession,
} from "./roomSession";

type VoiceTarget = Extract<ReportTarget, { kind: "VOICE" }>;
const VoiceReport = createContext<((target: VoiceTarget) => void) | null>(null);

// 상대가 퇴장하거나 통화 재연결로 명단이 사라져도 처음 선택한 참여자와 입력을 유지한다.
export function VoiceReportProvider({ children }: { children: ReactNode }) {
  const member = useMember();
  const session = useSession((s) => s.current);
  const left = useRoomSession((s) => s.left);
  const [report, setReport] = useState<{
    target: VoiceTarget;
    reporter: string;
    participant: string;
  } | null>(null);
  if (
    report &&
    (left ||
      report.reporter !== member?.userId ||
      report.target.roomId !== session?.roomId ||
      report.participant !== session?.participantId)
  ) {
    setReport(null);
  }
  function open(target: VoiceTarget) {
    if (!member || !session || session.roomId !== target.roomId || left) return;
    setReport({
      target,
      reporter: member.userId,
      participant: session.participantId,
    });
  }
  return (
    <VoiceReport.Provider value={open}>
      {children}
      {report && (
        <ReportDialog target={report.target} close={() => setReport(null)} />
      )}
    </VoiceReport.Provider>
  );
}

type Props = {
  id: string;
  nickname: string;
  enabled: boolean;
  talking: boolean;
  children: ReactNode;
};
export function ParticipantItem({
  id,
  nickname,
  enabled,
  talking,
  children,
}: Props) {
  const { t } = useDisplay();
  const className = talking ? "cr-speaking" : undefined;
  const menu = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const volume = useRoomSession((s) => s.participantVolumes[id] ?? 100);
  const muted = useRoomSession((s) => s.mutedParticipants.includes(id));
  const member = useMember();
  const roomId = useRoomSession((s) =>
    s.room &&
    s.myParticipantId &&
    s.myParticipantId !== id &&
    s.participants[id] &&
    !s.left &&
    !s.leaving
      ? s.roomId
      : null,
  );
  const serverVoice = useRoomSession((s) => !!s.room?.voiceChannel);
  const openReport = useContext(VoiceReport);
  const popoverId = useId();
  const avatar = <RoomAvatar nickname={nickname} />;
  if (!enabled)
    return (
      <li className={className}>
        {avatar}
        {children}
      </li>
    );
  function open(x: number, y: number) {
    const panel = menu.current;
    if (!panel) return;
    trigger.current?.focus({ preventScroll: true });
    panel.style.left = Math.max(8, x) + "px";
    panel.style.top = Math.max(8, y) + "px";
    if (!panel.matches(":popover-open")) panel.showPopover();
    panel.style.left =
      Math.max(8, Math.min(x, window.innerWidth - panel.offsetWidth - 8)) +
      "px";
    panel.style.top =
      Math.max(8, Math.min(y, window.innerHeight - panel.offsetHeight - 8)) +
      "px";
    panel.querySelector("input")?.focus({ preventScroll: true });
  }
  function openAtAvatar() {
    const rect = trigger.current?.getBoundingClientRect();
    if (rect) open(rect.left, rect.bottom + 4);
  }
  return (
    <li
      className={className}
      onContextMenu={(e) => {
        e.preventDefault();
        if (e.clientX || e.clientY) open(e.clientX, e.clientY);
        else openAtAvatar();
      }}
    >
      <button
        type="button"
        className="cr-member-trigger"
        ref={trigger}
        aria-label={nickname + " " + t("음량 설정")}
        title={
          nickname +
          (member && roomId && openReport
            ? " " + t("음량 설정 및 신고")
            : " " + t("음량 설정"))
        }
        aria-controls={popoverId}
        aria-haspopup="dialog"
        onClick={openAtAvatar}
        onKeyDown={(e) => {
          if (e.key === "ContextMenu" || (e.shiftKey && e.key === "F10")) {
            e.preventDefault();
            openAtAvatar();
          }
        }}
      >
        {avatar}
      </button>
      {children}
      <div
        id={popoverId}
        className="cr-peer-menu"
        role="dialog"
        aria-label={nickname + " " + t("음량 설정")}
        ref={menu}
        popover="auto"
        onKeyDown={(e) => {
          if (e.key === "Escape")
            trigger.current?.focus({ preventScroll: true });
        }}
      >
        <strong>
          {nickname}
          {t("님의 음량")}
        </strong>
        <label htmlFor={popoverId + "-level"}>
          {muted || volume === 0 ? (
            <VolumeX size={16} aria-hidden="true" />
          ) : (
            <Volume2 size={16} aria-hidden="true" />
          )}
          {t("개별 음량")} <output>{muted ? t("음소거") : volume + "%"}</output>
        </label>
        <input
          id={popoverId + "-level"}
          aria-label={nickname + " " + t("음량")}
          type="range"
          min={0}
          max={200}
          step={5}
          value={volume}
          aria-valuetext={volume + "%" + (muted ? t(", 음소거") : "")}
          onChange={(e) =>
            setRoomParticipantVolume(id, e.currentTarget.valueAsNumber)
          }
        />
        <small>
          {t(
            "이 사람의 원음과 번역음에 함께 적용돼요. 내 기기에서만 바뀌어요.",
          )}
        </small>
        <button
          type="button"
          onClick={() => setRoomParticipantMuted(id, !muted)}
        >
          {muted ? t("음소거 해제") : t("음소거")}
        </button>
        <button type="button" onClick={() => setRoomParticipantVolume(id, 100)}>
          {t("기본 음량으로")}
        </button>
        {member && roomId && openReport && (
          <button
            type="button"
            aria-label={nickname + " " + t("음성 발언 신고")}
            aria-haspopup="dialog"
            onClick={() => {
              menu.current?.hidePopover();
              trigger.current?.focus({ preventScroll: true });
              openReport({
                kind: "VOICE",
                participantId: id,
                label: nickname,
                roomId,
                serverVoice,
              });
            }}
          >
            {t("음성 발언 신고")}
          </button>
        )}
      </div>
    </li>
  );
}
