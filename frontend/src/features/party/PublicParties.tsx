import { useState } from "react";
import { Link, useLocation } from "react-router";
import { gameName, games, languages } from "../room/roomApi";
import { usePublicParties } from "./usePublicParties";

export function PublicParties() {
  const { state } = useLocation();
  const filters = state?.partySearch;
  const [game, setGame] = useState<string>(() =>
    typeof filters?.game === "string" && Object.hasOwn(games, filters.game)
      ? filters.game
      : "",
  );
  const [lang, setLang] = useState<string>(() =>
    typeof filters?.lang === "string" && Object.hasOwn(languages, filters.lang)
      ? filters.lang
      : "",
  );
  const [notice, setNotice] = useState(
    state?.partyError === "ROOM_FULL"
      ? "방이 가득 찼어요. 다른 파티를 선택해 주세요."
      : state?.partyError
        ? "초대가 만료됐어요. 다른 파티를 선택해 주세요."
        : "",
  );
  const { query, join, login } = usePublicParties(game, lang);
  return (
    <section className="public-parties" aria-label="공개 파티">
      <header>
        <h2>공개 파티</h2>
        {!login && (
          <>
            <select
              aria-label="게임 필터"
              value={game}
              onChange={(e) => {
                setGame(e.target.value);
                setNotice("");
              }}
            >
              <option value="">모든 게임</option>
              {Object.entries(games).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
            <select
              aria-label="말하기 언어 필터"
              value={lang}
              onChange={(e) => {
                setLang(e.target.value);
                setNotice("");
              }}
            >
              <option value="">모든 언어</option>
              {Object.entries(languages).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
            <button
              className="btn"
              type="button"
              disabled={query.isFetching}
              onClick={() => {
                setNotice("");
                void query.refetch();
              }}
            >
              {query.isError ? "다시 시도" : "새로고침"}
            </button>
          </>
        )}
      </header>
      {notice && <p role="alert">{notice}</p>}
      {login ? (
        <p>
          로그인한 회원만 공개 파티를 찾을 수 있어요.{" "}
          <Link to="/screens/login">로그인</Link>
        </p>
      ) : query.isError ? (
        <p role="status">목록을 불러오지 못했어요. 다시 시도해 주세요.</p>
      ) : query.isPending ? (
        <p role="status">빈자리가 있는 파티를 찾고 있어요.</p>
      ) : query.data.pages[0].items.length === 0 ? (
        <p role="status">조건에 맞는 빈자리가 없어요.</p>
      ) : (
        <>
          <ul>
            {query.data.pages
              .flatMap((page) => page.items)
              .map((item) => (
                <li key={item.inviteCode}>
                  <div>
                    <strong>{item.name}</strong>
                    <p>
                      {gameName(item.game)} ·{" "}
                      {item.langs.map((key) => languages[key]).join(" · ")}
                    </p>
                  </div>
                  <span>
                    {item.participants} / {item.capacity}명 · 빈자리{" "}
                    {item.capacity - item.participants}명
                  </span>
                  <button
                    type="button"
                    className="btn pri"
                    onClick={() => join(item.inviteCode)}
                    aria-label={item.name + " 참여하기"}
                  >
                    참여하기
                  </button>
                </li>
              ))}
          </ul>
          {query.hasNextPage && (
            <button
              className="btn"
              type="button"
              disabled={query.isFetching}
              onClick={() => void query.fetchNextPage()}
            >
              {query.isFetchingNextPage ? "불러오는 중…" : "더 보기"}
            </button>
          )}
        </>
      )}
    </section>
  );
}
