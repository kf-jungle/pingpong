import { useState } from "react";
import {
  gameMaps,
  gameName,
  games,
  mapName,
  type RoomSession,
} from "./roomApi";
import { changeRoom, useRoomSession } from "./roomSession";

/** 방에서 하는 게임과 맵. 방장만 바꾼다. */
export function RoomGameSettings({
  session,
  room,
}: {
  session: RoomSession;
  room: { game: string; map: string | null; hostId: string; myId: string };
}) {
  const [picked, setPicked] = useState<{ game: string; map: string | null }>();
  const changing = useRoomSession((s) => s.changingRoom);
  const error = useRoomSession((s) => s.roomChangeError);
  const leaving = useRoomSession((s) => s.leaving);
  const { game, map } = picked ?? room;
  const maps = Object.entries(gameMaps[game as keyof typeof gameMaps] ?? {});
  const now = [gameName(room.game)];
  if (room.map) now.push(mapName(room.game, room.map));
  return (
    <section className="cr-feedback">
      <strong aria-live="polite">게임 · {now.join(" · ")}</strong>
      {room.hostId === room.myId && (
        <form
          className="cr-game"
          onSubmit={(event) => {
            event.preventDefault();
            void changeRoom(session, { game, map });
          }}
        >
          <small>
            바꾸면 다음 말부터 그 게임의 용어로 통역해요. 지금 게임에서 고친
            용어는 숨겼다가 돌아오면 다시 보여 줘요.
          </small>
          <div>
            <select
              aria-label="게임"
              value={game}
              onChange={(event) =>
                setPicked({ game: event.target.value, map: null })
              }
            >
              {Object.entries(games).map(([key, name]) => (
                <option key={key} value={key}>
                  {name}
                </option>
              ))}
            </select>
            {maps.length > 0 && (
              <select
                aria-label="맵"
                value={map ?? ""}
                onChange={(event) =>
                  setPicked({ game, map: event.target.value || null })
                }
              >
                <option value="">모든 맵</option>
                {maps.map(([key, name]) => (
                  <option key={key} value={key}>
                    {name}
                  </option>
                ))}
              </select>
            )}
            <button
              type="submit"
              disabled={
                leaving ||
                !!changing ||
                (game === room.game && map === room.map)
              }
            >
              {changing && "game" in changing ? "변경 중…" : "게임 바꾸기"}
            </button>
          </div>
          {error && "game" in error.change && (
            <p role="alert">{error.message}</p>
          )}
        </form>
      )}
    </section>
  );
}
