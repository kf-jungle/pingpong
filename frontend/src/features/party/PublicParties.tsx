import { useEffect, useId, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { useInfiniteQuery } from "@tanstack/react-query";
import { noteLoginRequired } from "../account/account";
import { useInvitation } from "../onboarding/invitation";
import { ApiError } from "../../shared/api/client";
import {
  gameName,
  games,
  languages,
  searchPublicParties,
} from "../room/roomApi";

export function PublicParties() {
  const { state, key } = useLocation();
  const navigate = useNavigate();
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
  // 계정 전환이나 입장 화면에서 돌아온 뒤에는 이전 세션의 링크를 재사용하지 않는다.
  const view = useId();
  const query = useInfiniteQuery({
    queryKey: ["public-parties", view, game, lang],
    queryFn: ({ pageParam, signal }) =>
      searchPublicParties(game, lang, pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextBefore,
    networkMode: "always",
    gcTime: 0,
    retry: false,
  });
  function join(code: string) {
    // 초대 코드는 방문 기록에 남기지 않고, 입장 화면에서 빈자리를 다시 조회한다.
    useInvitation.setState({
      pending: { code, originKey: key },
      failure: null,
    });
    void navigate("/rooms/join", {
      state: { inviteFrom: key, partySearch: { game, lang } },
    });
  }
  const login =
    query.error instanceof ApiError && query.error.code === "LOGIN_REQUIRED";
  useEffect(() => {
    if (login) noteLoginRequired(query.error);
  }, [login, query.error]);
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
