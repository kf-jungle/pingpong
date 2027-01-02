import { useDisplay } from "../../shared/display/language";
import { useId, useRef, useState } from "react";
import { Check, ChevronDown, Gamepad2 } from "lucide-react";
import {
  gameMaps,
  gameName,
  games,
  mapName,
  type RoomSession,
} from "./roomApi";
import { changeRoom, useRoomSession } from "./roomSession";

/** 방 위쪽에 보이는 게임과 맵. 방장은 눌러서 바로 바꾼다. */
export function RoomGame({
  session,
  room,
}: {
  session?: RoomSession;
  room: { game: string; map: string | null; hostId: string; myId: string };
}) {
  const { t } = useDisplay();
  const id = useId();
  const menu = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  /** 메뉴를 열고 닫을 때마다 는다. */
  const toggles = useRef(0);
  const [open, setOpen] = useState(false);
  const busy = useRoomSession((s) => !!s.changingRoom || s.leaving);
  const error = useRoomSession((s) => s.roomChangeError);
  const name = (
    <>
      <Gamepad2 size={18} aria-hidden="true" />
      <span aria-live="polite">
        {t(gameName(room.game))}
        {room.map && " · " + t(mapName(room.game, room.map))}
      </span>
    </>
  );
  if (!session || room.hostId !== room.myId)
    return <small className="cr-game">{name}</small>;

  const maps = Object.entries(
    gameMaps[room.game as keyof typeof gameMaps] ?? {},
  );
  const choice = (
    text: string,
    now: boolean,
    change: { game: string; map: string | null },
  ) => (
    <button
      key={text}
      type="button"
      aria-pressed={now}
      disabled={busy}
      onClick={async () => {
        if (!now) {
          const opened = toggles.current;
          await changeRoom(session, change);
          // 바꾸지 못했으면 이유를 읽을 수 있게 열어 둔다. 기다리는 동안 직접 닫았으면 하던 일을 방해하지 않는다.
          if (
            useRoomSession.getState().roomChangeError ||
            toggles.current !== opened
          )
            return;
        }
        menu.current?.hidePopover();
        // 바꾸는 동안 누른 단추가 꺼져 있어서 키보드 위치가 저절로 돌아오지 않는다.
        trigger.current?.focus({ preventScroll: true });
      }}
    >
      {text}
      {now && <Check size={15} aria-hidden="true" />}
    </button>
  );
  return (
    <>
      <button
        type="button"
        className="cr-manage cr-game"
        ref={trigger}
        title={t("게임 바꾸기")}
        popoverTarget={id}
      >
        {name}
        <ChevronDown size={14} aria-hidden="true" />
      </button>
      <div
        id={id}
        className="cr-peer-menu cr-game-menu"
        ref={menu}
        popover="auto"
        role="group"
        aria-label={t("게임 바꾸기")}
        onToggle={(event) => {
          toggles.current++;
          setOpen(event.newState === "open");
        }}
      >
        {open && (
          <>
            {Object.entries(games).map(([game, text]) =>
              choice(text, game === room.game, { game, map: null }),
            )}
            {maps.length > 0 && (
              <div role="group" aria-label={t("맵")}>
                {choice("모든 맵", !room.map, { game: room.game, map: null })}
                {maps.map(([map, text]) =>
                  choice(text, map === room.map, { game: room.game, map }),
                )}
              </div>
            )}
            <small>
              {t(
                "다음 말부터 이 게임의 용어로 통역해요. 지금 게임에서 고친 용어는 돌아오면 다시 보여요.",
              )}
            </small>
            {error && "game" in error.change && (
              <p role="alert">{t(error.message)}</p>
            )}
          </>
        )}
      </div>
    </>
  );
}
