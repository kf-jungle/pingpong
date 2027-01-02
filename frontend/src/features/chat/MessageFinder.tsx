import { createPortal } from "react-dom";
import { useEffect, useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { Search } from "lucide-react";

import { channelPath } from "../channel/serverApi";
import { PlanDialog } from "./PlanDialog";
import { search, type Hit } from "./planningApi";
import { onChange } from "./messageApi";

function dayBoundary(day: string, end = false) {
  const date = new Date(day + "T00:00:00");
  if (end) date.setDate(date.getDate() + 1);
  return date.toISOString();
}

type Source = { user: string; channel: string; server?: string };
export function MessageFinder({
  searchSlot,
  ...props
}: Source & { showAll: () => void; searchSlot?: HTMLElement | null }) {
  const [open, setOpen] = useState(false);
  const trigger = (
    <button
      type="button"
      onClick={() => setOpen(true)}
      aria-label="메시지 검색"
      title="메시지 검색"
    >
      <Search size={19} />
    </button>
  );
  return (
    <>
      {searchSlot ? createPortal(trigger, searchSlot) : trigger}
      {open && <Finder {...props} close={() => setOpen(false)} />}
    </>
  );
}
function Finder({
  user,
  server,
  channel,
  showAll,
  close,
}: Source & { showAll: () => void; close: () => void }) {
  const navigate = useNavigate();
  const [query, setQuery] = useState<Record<string, string>>({});
  const [problem, warn] = useState("");
  const results = useInfiniteQuery({
    queryKey: ["message-search", user, server, query],
    gcTime: 0,
    retry: false,
    refetchInterval: 15000,
    initialPageParam: null as Hit | null,
    queryFn: ({ pageParam, signal }) => {
      const params = { ...query };
      if (server) params.server = server;
      if (pageParam) {
        params.before = pageParam.at;
        params.before_id = pageParam.id;
      }
      return search(params, signal);
    },
    getNextPageParam: (p) => (p.more ? p.items.at(-1) : undefined),
  });
  const { refetch } = results;
  useEffect(
    () =>
      onChange((owner) => {
        if (owner === user) void refetch();
      }),
    [user, refetch],
  );
  const channels = results.data?.pages[0]?.channels ?? [];
  const rows = results.data?.pages.flatMap((p) => p.items) ?? [];
  const active = Object.keys(query).length > 0;
  function jump(hit: Hit) {
    const room = channels.find((c) => c.id === hit.channel);
    if (!room) return;
    const path =
      server && (room.type === "text" || room.type === "announcement")
        ? channelPath(server, { channelId: room.id, type: room.type })
        : "/screens/dm?" + new URLSearchParams({ channel_id: room.id });
    showAll();
    close();
    void navigate(path, {
      state: { messageFocus: { id: hit.id, seq: hit.seq, channel: room.id } },
    });
  }
  return (
    <PlanDialog side title="메시지 검색" close={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          const field = (s: string) => String(data.get(s) ?? "").trim();
          const params: Record<string, string> = {};
          for (const key of ["q", "author", "channel"])
            if (field(key)) params[key] = field(key);
          if (field("start")) params.from = dayBoundary(field("start"));
          if (field("end")) params.until = dayBoundary(field("end"), true);
          if (params.from && params.until && params.from >= params.until) {
            warn("종료일은 시작일과 같거나 이후여야 해요.");
            return;
          }
          if (!Object.keys(params).length) {
            warn("검색어나 조건을 하나 이상 입력해 주세요.");
            return;
          }
          warn("");
          setQuery(params);
          if (JSON.stringify(params) === JSON.stringify(query)) void refetch();
        }}
      >
        <label>
          검색어
          <input
            autoFocus
            type="search"
            name="q"
            maxLength={200}
            placeholder="원문 또는 번역문 검색"
          />
        </label>
        <div className="plan-grid">
          <label>
            작성자
            <input
              name="author"
              maxLength={128}
              placeholder="닉네임 또는 닉네임#태그"
            />
          </label>
          <label>
            {server ? "채널" : "대화"}
            <select name="channel" defaultValue="">
              <option value="">{server ? "서버 전체" : "전체 DM"}</option>
              {channels.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {channel === c.id ? " (현재)" : ""}
                </option>
              ))}
            </select>
          </label>
          <label>
            시작일
            <input type="date" name="start" />
          </label>
          <label>
            종료일
            <input type="date" name="end" />
          </label>
        </div>
        <footer>
          <button
            type="reset"
            onClick={() => {
              setQuery({});
              warn("");
            }}
          >
            초기화
          </button>
          <button className="plan-primary" disabled={results.isFetching}>
            <Search size={15} />
            검색
          </button>
        </footer>
      </form>
      {problem && <p role="alert">{problem}</p>}
      {results.isError ? (
        <button onClick={() => void refetch()}>
          결과를 불러오지 못했어요. 다시 시도
        </button>
      ) : results.isPending ? (
        <p role="status">불러오는 중…</p>
      ) : (
        active && (
          <div className="plan-hits">
            <small role="status">
              {rows.length
                ? "검색 결과 · 최신순"
                : "조건에 맞는 메시지가 없어요."}
            </small>
            {rows.map((hit) => (
              <button key={hit.id} type="button" onClick={() => jump(hit)}>
                <small>
                  {channels.find((c) => c.id === hit.channel)?.name} ·{" "}
                  {new Date(hit.at).toLocaleString("ko-KR")}
                </small>
                <strong>{hit.name}</strong>
                <span>
                  <Highlight text={hit.text || "첨부파일"} term={query.q} />
                </span>
                {hit.translation && (
                  <span>
                    번역 · <Highlight text={hit.translation} term={query.q} />
                  </span>
                )}
              </button>
            ))}
            {results.hasNextPage && (
              <button
                disabled={results.isFetching}
                onClick={() => void results.fetchNextPage()}
              >
                더 보기
              </button>
            )}
          </div>
        )
      )}
    </PlanDialog>
  );
}
function Highlight({ text, term }: { text: string; term?: string }) {
  const i = term ? text.toLowerCase().indexOf(term.toLowerCase()) : -1;
  return i < 0 || !term ? (
    text
  ) : (
    <>
      {text.slice(0, i)}
      <mark>{text.slice(i, i + term.length)}</mark>
      {text.slice(i + term.length)}
    </>
  );
}
