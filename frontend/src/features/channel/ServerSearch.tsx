import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { BadgeCheck } from "lucide-react";
import { Link, useNavigate } from "react-router";
import { useMember } from "../account/account";
import { gameName, games, languages } from "../room/roomApi";
import {
  discoverServers,
  joinPublicServer,
  maxPublicServers,
  publicJoinError,
  type PublicServer,
  type ServerFilters,
} from "./publicServerApi";
import { Retry } from "./Retry";
import { RulesDialog } from "./RulesDialog";
import { maxNameLength, serverPath, useServers } from "./serverApi";
import { useServerJoin } from "./useServerJoin";
// 공개 파티 목록과 같은 모양을 쓴다.
import "../party/home.css";
import "./serverSearch.css";

const everything: ServerFilters = { name: "", game: "", official: false };

/** 공개 서버를 찾아 초대 없이 들어가는 화면. */
export function ServerSearch() {
  const member = useMember();
  return (
    <div className="pg-s web-content">
      {member ? (
        // 계정이 바뀌면 앞 계정의 검색과 가입 결과를 지운다.
        <Search key={member.userId} userId={member.userId} />
      ) : (
        <p className="web-empty">로그인하면 공개 서버를 찾을 수 있어요.</p>
      )}
    </div>
  );
}

function Search({ userId }: { userId: string }) {
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [filters, setFilters] = useState(everything);
  const found = useQuery({
    queryKey: ["public-servers", userId, filters],
    queryFn: ({ signal }) => discoverServers(filters, signal),
    networkMode: "always",
    retry: false,
    gcTime: 0,
  });
  // 내 서버 목록을 받지 못해도 참여하기를 누르면 이미 들어간 서버가 열린다.
  const mine = useServers();
  const join = useServerJoin(joinPublicServer);
  const busy = join.isPending || join.isSuccess;
  // 규칙을 읽고 있는 서버. 목록에서 찾아 그사이 바뀐 규칙이 바로 보이게 한다.
  const [reading, setReading] = useState<string>();
  const read = found.data?.find((server) => server.serverId === reading);
  const rules = read?.rules;
  function enter(server: PublicServer) {
    join.mutate(server, {
      onSuccess: ({ serverId }) =>
        void navigate(serverPath(serverId), { state: { openMenu: true } }),
      // 그사이 비공개로 바뀐 서버를 목록에서 지우고 바뀐 규칙을 받는다.
      onError: () => void found.refetch(),
    });
  }
  function search(change: Partial<ServerFilters>) {
    join.reset();
    setFilters({ ...filters, name: name.trim(), ...change });
  }
  return (
    <section className="public-parties server-found" aria-label="공개 서버">
      <form
        className="server-search"
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          // 조건이 그대로면 그사이 바뀐 목록을 다시 받는다.
          if (name.trim() === filters.name) void found.refetch();
          search({});
        }}
      >
        <input
          type="search"
          className="rev-input"
          aria-label="서버 이름"
          placeholder="서버 이름"
          maxLength={maxNameLength}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        {/* 가입하는 동안 조건을 바꾸면 끝난 뒤 새 서버로 가지 못한다. */}
        <button type="submit" className="btn" disabled={busy}>
          찾기
        </button>
        <select
          aria-label="게임"
          disabled={busy}
          value={filters.game}
          onChange={(event) => search({ game: event.target.value })}
        >
          <option value="">모든 게임</option>
          {Object.entries(games).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
        <label>
          <input
            type="checkbox"
            disabled={busy}
            checked={filters.official}
            onChange={(event) => search({ official: event.target.checked })}
          />
          공식 서버만
        </label>
      </form>
      {join.error && !rules && (
        <p role="alert">{publicJoinError(join.error)}</p>
      )}
      {found.isError ? (
        <Retry
          text="공개 서버를 불러오지 못했어요."
          retry={() => void found.refetch()}
        />
      ) : found.isPending ? (
        <p role="status">공개 서버를 찾고 있어요.</p>
      ) : found.data.length === 0 ? (
        <p role="status">
          {filters.name || filters.game || filters.official
            ? "조건에 맞는 공개 서버가 없어요."
            : "아직 공개 서버가 없어요."}
        </p>
      ) : (
        <ul aria-busy={found.isFetching}>
          {found.data.map((server) => (
            <li key={server.serverId}>
              <div>
                <strong>{server.name}</strong>
                {server.official && (
                  <span className="server-official">
                    <BadgeCheck size={15} aria-hidden="true" />
                    공식
                  </span>
                )}
                <p>
                  {[
                    server.game && gameName(server.game),
                    ...server.langs.map((lang) => languages[lang]),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
              <span>멤버 {server.memberCount}명</span>
              {mine.data?.some((my) => my.serverId === server.serverId) ? (
                <Link
                  className="btn"
                  to={serverPath(server.serverId)}
                  state={{ openMenu: true }}
                  aria-label={server.name + " 열기"}
                >
                  열기
                </Link>
              ) : (
                <button
                  type="button"
                  className="btn pri"
                  disabled={busy}
                  aria-label={server.name + " 참여하기"}
                  onClick={() => {
                    if (server.rules) {
                      join.reset();
                      setReading(server.serverId);
                      return;
                    }
                    // 들어간 뒤에는 되돌릴 수 없어서 잘못 누른 것인지 한 번 묻는다.
                    if (
                      !window.confirm(
                        `'${server.name}' 서버에 들어갈까요? 서버에서 나가는 기능은 아직 없어요.`,
                      )
                    )
                      return;
                    enter(server);
                  }}
                >
                  {busy && join.variables?.serverId === server.serverId
                    ? "들어가는 중…"
                    : "참여하기"}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {(found.data?.length ?? 0) >= maxPublicServers && (
        <p>{maxPublicServers}개까지만 보여요. 이름이나 게임으로 좁혀 보세요.</p>
      )}
      {read && rules && (
        <RulesDialog
          server={read}
          rules={rules}
          busy={busy}
          error={join.error}
          close={() => setReading(undefined)}
          change={join.reset}
          join={() => enter(read)}
        />
      )}
    </section>
  );
}
