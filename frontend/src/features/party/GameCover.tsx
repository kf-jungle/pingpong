import { covers } from "./gameCovers";

/** 카드 위쪽의 게임 그림. 게임을 고르지 않았으면 빈 배경만 보인다. */
export function GameCover({ game }: { game: string | null }) {
  return (
    <span className="art">
      {game && Object.hasOwn(covers, game) && (
        <svg
          className="art-s"
          viewBox="0 0 480 270"
          preserveAspectRatio="xMidYMid slice"
          aria-hidden="true"
        >
          <use
            href={"/game-icons.svg#art-" + covers[game as keyof typeof covers]}
          />
        </svg>
      )}
    </span>
  );
}
