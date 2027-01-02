import { useDisplay } from "../../shared/display/language";
import { useState } from "react";
import { Link } from "react-router";
import { ArrowRight } from "lucide-react";
import { games } from "../room/roomApi";
import { GameCover } from "./GameCover";
import { covers } from "./gameCovers";
import { GameTabs } from "./GameTabs";
import "./home.css";

const gameKeys = Object.keys(covers) as (keyof typeof games)[];

export function GameDirectory() {
  const { t } = useDisplay();
  const [filter, setFilter] = useState("");
  return (
    <>
      <GameTabs value={filter} onChange={setFilter} />
      <div className="pg-b">
        <ul className="x-cards rev-games server-games">
          {gameKeys
            .filter((key) => !filter || filter === key)
            .map((key) => (
              <li key={key}>
                <GameCover game={key} />
                <div>
                  <div className="server-label">
                    <b>{t(games[key])}</b>
                  </div>
                  <Link
                    className="btn"
                    to="/rooms/new"
                    state={{ game: key }}
                    aria-label={t("{0} 방 만들기", t(games[key]))}
                  >
                    {t("방 만들기")} <ArrowRight size={17} />
                  </Link>
                </div>
              </li>
            ))}
        </ul>
      </div>
    </>
  );
}
