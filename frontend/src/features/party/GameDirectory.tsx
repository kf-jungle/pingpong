import { useState } from "react";
import { Link } from "react-router";
import { ArrowRight } from "lucide-react";
import { games } from "../room/roomApi";
import "./home.css";

// 게임은 방 생성 API가 지원하는 분류다. 서버나 파티가 존재한다고 가정하지 않는다.
const covers = {
  pubg: "isle",
  overwatch2: "city",
  valorant: "plan",
  lol: "lanes",
  lostark: "raid",
  minecraft: "block",
} satisfies Record<keyof typeof games, string>;
const gameKeys = Object.keys(covers) as (keyof typeof games)[];

export function GameDirectory() {
  const [filter, setFilter] = useState("");
  return (
    <>
      <div className="fb" role="group" aria-label="게임">
        {["", ...gameKeys].map((key) => (
          <button
            type="button"
            key={key}
            className={key === filter ? "on" : ""}
            aria-pressed={key === filter}
            onClick={() => setFilter(key)}
          >
            {key ? games[key as keyof typeof games] : "전체"}
          </button>
        ))}
      </div>
      <div className="pg-b">
        <ul className="x-cards rev-games server-games">
          {gameKeys
            .filter((key) => !filter || filter === key)
            .map((key) => (
              <li key={key}>
                <span className="art">
                  <svg
                    className="art-s"
                    viewBox="0 0 480 270"
                    preserveAspectRatio="xMidYMid slice"
                    aria-hidden="true"
                  >
                    <use href={"/game-icons.svg#art-" + covers[key]} />
                  </svg>
                </span>
                <div>
                  <div className="server-label">
                    <b>{games[key]}</b>
                  </div>
                  <Link
                    className="btn"
                    to="/rooms/new"
                    state={{ game: key }}
                    aria-label={games[key] + " 방 만들기"}
                  >
                    방 만들기 <ArrowRight size={17} />
                  </Link>
                </div>
              </li>
            ))}
        </ul>
      </div>
    </>
  );
}
