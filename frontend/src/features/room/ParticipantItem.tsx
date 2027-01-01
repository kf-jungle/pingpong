import { useId, useRef, type ReactNode } from "react";
import { Volume2, VolumeX } from "lucide-react";
import { RoomAvatar } from "./RoomAvatar";
import {
  setRoomParticipantMuted,
  setRoomParticipantVolume,
  useRoomSession,
} from "./roomSession";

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
  const className = talking ? "cr-speaking" : undefined;
  const menu = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const volume = useRoomSession((s) => s.participantVolumes[id] ?? 100);
  const muted = useRoomSession((s) => s.mutedParticipants.includes(id));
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
        aria-label={nickname + " 음량 설정"}
        title={nickname + " 음량 설정"}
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
        aria-label={nickname + " 음량 설정"}
        ref={menu}
        popover="auto"
        onKeyDown={(e) => {
          if (e.key === "Escape")
            trigger.current?.focus({ preventScroll: true });
        }}
      >
        <strong>{nickname}님의 음량</strong>
        <label htmlFor={popoverId + "-level"}>
          {muted || volume === 0 ? (
            <VolumeX size={16} aria-hidden="true" />
          ) : (
            <Volume2 size={16} aria-hidden="true" />
          )}
          개별 음량 <output>{muted ? "음소거" : volume + "%"}</output>
        </label>
        <input
          id={popoverId + "-level"}
          aria-label={nickname + " 음량"}
          type="range"
          min={0}
          max={200}
          step={5}
          value={volume}
          aria-valuetext={volume + "%" + (muted ? ", 음소거" : "")}
          onChange={(e) =>
            setRoomParticipantVolume(id, e.currentTarget.valueAsNumber)
          }
        />
        <small>
          이 사람의 원음과 번역음에 함께 적용돼요. 내 기기에서만 바뀌어요.
        </small>
        <button
          type="button"
          onClick={() => setRoomParticipantMuted(id, !muted)}
        >
          {muted ? "음소거 해제" : "음소거"}
        </button>
        <button type="button" onClick={() => setRoomParticipantVolume(id, 100)}>
          기본 음량으로
        </button>
      </div>
    </li>
  );
}
