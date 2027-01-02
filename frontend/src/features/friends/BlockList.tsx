import { useDisplay } from "../../shared/display/language";
import { useState } from "react";
import { Link } from "react-router";
import { dmError } from "../dm/dmApi";
import { RoomAvatar } from "../room/RoomAvatar";
import { useBlocks, useSetBlocked } from "./blockApi";
import "./friends.css";

export function BlockList() {
  const { t } = useDisplay();
  const blocks = useBlocks();
  const unblock = useSetBlocked(false);
  const [search, setSearch] = useState("");
  const filter = search.trim().toLowerCase();
  const people = blocks.data?.items.filter((person) =>
    (person.nickname + "#" + person.tag).toLowerCase().includes(filter),
  );
  return (
    <div className="pg-s web-content friend-panel">
      <nav className="fb" aria-label={t("관련 화면")}>
        <Link className="btn" to="/screens/friends">
          {t("친구 목록")}
        </Link>
      </nav>
      <div className="fb">
        <input
          type="search"
          className="rev-input"
          aria-label={t("차단한 사용자 검색")}
          placeholder={t("닉네임 또는 식별번호 검색")}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>
      {unblock.isError && (
        <p role="alert">
          {t(dmError(unblock.error))}{" "}
          <button
            className="btn"
            onClick={() => unblock.mutate(unblock.variables)}
          >
            {t("다시 시도")}
          </button>
        </p>
      )}
      {blocks.isPending && <p role="status">{t("목록을 불러오고 있어요.")}</p>}
      {blocks.isError && (
        <p role="alert">
          {t("차단 목록을 불러오지 못했어요.")}{" "}
          <button
            className="btn"
            disabled={blocks.isFetching}
            onClick={() => void blocks.refetch()}
          >
            {t("다시 시도")}
          </button>
        </p>
      )}
      {people && !people.length && (
        <p className="web-empty">
          {filter ? t("검색 결과가 없어요.") : t("차단한 사용자가 없어요.")}
        </p>
      )}
      <ul>
        {people?.map((person) => (
          <li className="friend-row" key={person.userId}>
            <RoomAvatar nickname={person.nickname} />
            <div>
              <strong>{person.nickname}</strong>{" "}
              <span className="mut">#{person.tag}</span>
            </div>
            <button
              className="btn"
              disabled={unblock.isPending}
              onClick={() => unblock.mutate(person.userId)}
            >
              {t("차단 해제")}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
