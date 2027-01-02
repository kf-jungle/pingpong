import { useDisplay } from "../../shared/display/language";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { BadgeCheck } from "lucide-react";
import { Link, useNavigate } from "react-router";
import { useMember } from "../account/account";
import { GameCover } from "../party/GameCover";
import { GameTabs } from "../party/GameTabs";
import { entryOutcomeUnknown, gameName, languages } from "../room/roomApi";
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
import "./serverSearch.css";

const everything: ServerFilters = { name: "", game: "", official: false };

/** 공개 서버를 찾아 초대 없이 들어가는 화면. */
export function ServerSearch() {
  const { t } = useDisplay();
  const member = useMember();
  return (
    <div className="pg-s web-content">
      {member ? (
        // 계정이 바뀌면 앞 계정의 검색과 가입 결과를 지운다.
        <Search key={member.userId} userId={member.userId} />
      ) : (
        <p className="web-empty">
          {t("로그인하면 공개 서버를 찾을 수 있어요.")}
        </p>
      )}
    </div>
  );
}

/** 아래쪽 카드에서 참여하면 목록 위의 안내가 화면 밖에 있다. */
function reveal(notice: HTMLElement | null) {
  notice?.scrollIntoView?.({ block: "nearest" });
}

function Search({ userId }: { userId: string }) {
  const { t } = useDisplay();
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
  const mine = useServers();
  const join = useServerJoin((server: PublicServer) =>
    joinPublicServer(server, userId),
  );
  // 가입 처리 중이거나 거절된 서버는 이전 명단으로 열지 않는다. 응답 유실만 명단으로 복구한다.
  const joined = (serverId?: string) =>
    !(
      join.variables?.serverId === serverId &&
      (join.isPending || (join.isError && !entryOutcomeUnknown(join.error)))
    ) && mine.data?.some((my) => my.serverId === serverId);
  const busy = join.isPending || join.isSuccess;
  // 규칙을 읽고 있는 서버. 목록에서 찾아 그사이 바뀐 규칙이 바로 보이게 한다.
  const [reading, setReading] = useState<string>();
  // 응답만 끊기고 가입은 됐으면 닫는다.
  const read = found.data?.find(
    (server) =>
      server.serverId === reading && (busy || !joined(server.serverId)),
  );
  const rules = read?.rules;
  // 목록에서 빠지거나 규칙이 없어지면 잊는다. 남겨 두면 나중에 창이 저절로 다시 열린다.
  if (reading && found.data && !rules) setReading(undefined);
  function search(change: Partial<ServerFilters>) {
    join.reset();
    setFilters({ ...filters, name: name.trim(), ...change });
  }
  function open(server: PublicServer) {
    if (server.rules) {
      join.reset();
      setReading(server.serverId);
      return;
    }
    if (
      !window.confirm(
        t(
          "'{0}' 서버에 들어갈까요? 나중에 멤버 관리에서 서버를 나갈 수 있어요.",
          server.name,
        ),
      )
    )
      return;
    enter(server);
  }
  function enter(server: PublicServer) {
    join.mutate(server, {
      onSuccess: ({ serverId }) =>
        void navigate(serverPath(serverId), { state: { openMenu: true } }),
      // 그사이 비공개로 바뀐 서버를 목록에서 지우고 바뀐 규칙을 받는다.
      onError: () => void found.refetch(),
    });
  }
  return (
    <>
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
          aria-label={t("서버 이름")}
          placeholder={t("서버 이름")}
          maxLength={maxNameLength}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        {/* 가입하는 동안 조건을 바꾸면 끝난 뒤 새 서버로 가지 못한다. */}
        <button type="submit" className="btn" disabled={busy}>
          {t("찾기")}
        </button>
        <label>
          <input
            type="checkbox"
            disabled={busy}
            checked={filters.official}
            onChange={(event) => search({ official: event.target.checked })}
          />
          {t("공식 서버만")}
        </label>
      </form>
      <GameTabs
        value={filters.game}
        disabled={busy}
        onChange={(game) => search({ game })}
      />
      {join.error &&
        !rules &&
        (joined(join.variables.serverId) ? (
          // 응답만 끊기고 가입은 됐다. 그사이 비공개가 되면 카드가 사라지므로 여기서도 연다.
          <p key="joined" ref={reveal} role="status">
            {t("서버에 들어갔어요.")}{" "}
            <Link
              to={serverPath(join.variables.serverId)}
              state={{ openMenu: true }}
            >
              {t("서버 열기")}
            </Link>
          </p>
        ) : (
          <p ref={reveal} role="alert">
            {t(publicJoinError(join.error))}
          </p>
        ))}
      {found.isError ? (
        <Retry
          text={t("공개 서버를 불러오지 못했어요.")}
          retry={() => void found.refetch()}
        />
      ) : // 내 서버를 알기 전에 그리면 참여하기가 잠깐 보였다가 열기로 바뀐다.
      found.isPending || mine.isPending ? (
        <p role="status">{t("공개 서버를 찾고 있어요.")}</p>
      ) : found.data.length === 0 ? (
        <p role="status">
          {filters.name || filters.game || filters.official
            ? t("조건에 맞는 공개 서버가 없어요.")
            : t("아직 공개 서버가 없어요.")}
        </p>
      ) : (
        <>
          {!mine.data && (
            <Retry
              text={t(
                "이미 들어간 서버를 구분하지 못했어요. 참여하기를 눌러도 그대로 열려요.",
              )}
              retry={() => void mine.refetch()}
            />
          )}
          <ul
            className="dsc server-cards"
            aria-label={t("공개 서버")}
            aria-busy={found.isFetching}
          >
            {found.data.map((server) => (
              <li key={server.serverId}>
                <About server={server} />
                {joined(server.serverId) ? (
                  <Link
                    className="btn blk"
                    to={serverPath(server.serverId)}
                    state={{ openMenu: true }}
                    aria-label={server.name + " " + t("열기")}
                  >
                    {t("열기")}
                  </Link>
                ) : (
                  <button
                    type="button"
                    className="btn blk pri"
                    disabled={busy}
                    aria-label={server.name + " " + t("참여하기")}
                    onClick={() => open(server)}
                  >
                    {busy && join.variables?.serverId === server.serverId
                      ? t("들어가는 중…")
                      : t("참여하기")}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      {(found.data?.length ?? 0) >= maxPublicServers && (
        <p>
          {maxPublicServers}
          {t("개까지만 보여요. 이름이나 게임으로 좁혀 보세요.")}
        </p>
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
    </>
  );
}

function About({ server }: { server: PublicServer }) {
  const { t } = useDisplay();
  return (
    <>
      <GameCover game={server.game} />
      <span className="rb" aria-hidden="true">
        {[...server.name.trim()][0]}
      </span>
      <div className="server-name">
        <b>{server.name}</b>
        {server.official && (
          <span className="server-official">
            <BadgeCheck size={15} aria-hidden="true" />
            {t("공식")}
          </span>
        )}
      </div>
      <p className="mut">
        {server.game ? t(gameName(server.game)) : t("게임을 정하지 않음")}
      </p>
      <p className="gin">
        <span>
          {t("멤버")} {server.memberCount}
          {t("명")}
        </span>
        {server.langs.map((lang) => (
          <span className="lang" key={lang}>
            {t(languages[lang])}
          </span>
        ))}
      </p>
    </>
  );
}
