import { games } from "../room/roomApi";
import { covers } from "./gameCovers";

/** 게임 하나나 전체를 고르는 줄. 전체는 빈 글자다. */
export function GameTabs({
  value,
  disabled,
  onChange,
}: {
  value: string;
  disabled?: boolean;
  onChange: (game: string) => void;
}) {
  return (
    <div className="fb" role="group" aria-label="게임">
      {["", ...Object.keys(covers)].map((key) => (
        <button
          type="button"
          key={key}
          className={key === value ? "on" : ""}
          aria-pressed={key === value}
          disabled={disabled}
          onClick={() => onChange(key)}
        >
          {key ? games[key as keyof typeof games] : "전체"}
        </button>
      ))}
    </div>
  );
}
