import { useEffect, useId, useRef, useState } from "react";
import { ChevronDown, ChevronRight, Plus } from "lucide-react";
import { Link } from "react-router";
import { ChannelCreateDialog } from "./ChannelCreateDialog";
import { channelIcons } from "./channelIcons";
import {
  channelPath,
  useSelectedChannel,
  useServer,
  useServers,
  type Channel,
} from "./serverApi";
import { openServer, toggleCategory, useServerTree } from "./serverTreeState";
import "./servers.css";

/** 왼쪽 메뉴의 내 서버. 한 번에 한 서버만 펼친다. */
export function ServerTree({ onSelect }: { onSelect: () => void }) {
  const servers = useServers();
  const selected = useSelectedChannel();
  const chosen = useServerTree((s) => s.open);
  const items = servers.data ?? [];
  // 직접 펼치거나 접기 전에는 보고 있는 서버나 하나뿐인 서버를 펼쳐 둔다.
  const open =
    chosen === undefined
      ? (selected.serverId ??
        (items.length === 1 ? items[0].serverId : undefined))
      : chosen;
  return (
    <section className="server-tree" aria-label="내 서버">
      <h3>
        내 서버
        {items.length > 0 && (
          <Link className="ib" to="/screens/server-create" title="서버 만들기">
            <Plus size={18} aria-hidden="true" />
            <span className="sr-only">서버 만들기</span>
          </Link>
        )}
      </h3>
      {servers.isPending && <p role="status">불러오는 중…</p>}
      {servers.isError && (
        <Retry
          text="서버 목록을 불러오지 못했어요."
          retry={() => void servers.refetch()}
        />
      )}
      {servers.data?.length === 0 && (
        <Link className="sy-item" to="/screens/server-create">
          <Plus className="ic" />첫 서버 만들기
        </Link>
      )}
      {items.map((server) => (
        <ServerItem
          key={server.serverId}
          {...server}
          open={open === server.serverId}
          onSelect={onSelect}
        />
      ))}
    </section>
  );
}

function Retry({ text, retry }: { text: string; retry: () => void }) {
  return (
    <p role="alert">
      {text}
      <button type="button" onClick={retry}>
        다시 시도
      </button>
    </p>
  );
}

function ServerItem({
  serverId,
  name,
  open,
  onSelect,
}: {
  serverId: string;
  name: string;
  open: boolean;
  onSelect: () => void;
}) {
  const id = useId();
  const server = useServer(open ? serverId : null);
  const folded = useServerTree((s) => s.folded);
  // undefined면 창을 닫은 상태다. null은 카테고리 없이 추가한다.
  const [adding, setAdding] = useState<string | null>();
  const data = open ? server.data : undefined;
  // 권한을 잃으면 창도 닫는다. 남겨 두면 다시 볼 수 있게 됐을 때 저절로 열린다.
  if (adding !== undefined && !data?.canCreateChannel) setAdding(undefined);
  const Chevron = open ? ChevronDown : ChevronRight;
  const inside = (categoryId: string | null) =>
    data?.channels.filter((channel) => channel.categoryId === categoryId) ?? [];
  const list = (channels: Channel[]) =>
    channels.length > 0 && (
      <ul>
        {channels.map((channel) => (
          <li key={channel.channelId}>
            <ChannelLink
              serverId={serverId}
              channel={channel}
              onSelect={onSelect}
            />
          </li>
        ))}
      </ul>
    );
  const addButton = (label: string, categoryId: string | null) =>
    data?.canCreateChannel && (
      <button
        type="button"
        className="ib"
        title={label}
        onClick={() => setAdding(categoryId)}
      >
        <Plus size={16} aria-hidden="true" />
        <span className="sr-only">{label}</span>
      </button>
    );
  return (
    <div className="server-item">
      <div className="server-row">
        <button
          type="button"
          className="sy-item"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => openServer(open ? null : serverId)}
        >
          <Chevron className="ic" aria-hidden="true" />
          <span className="t">{name}</span>
        </button>
        {addButton(`${name}에 채널 추가`, null)}
      </div>
      <div id={id} hidden={!open}>
        {open && server.isPending && <p role="status">불러오는 중…</p>}
        {open && (server.denied || server.failed) && (
          <Retry
            text={
              server.denied
                ? "이 서버를 볼 수 없어요."
                : "채널을 불러오지 못했어요."
            }
            retry={() => void server.refetch()}
          />
        )}
        {data?.channels.length === 0 && data.categories.length === 0 && (
          <p>아직 채널이 없어요.</p>
        )}
        {list(inside(null))}
        {data?.categories.map((category) => {
          const closed = folded.includes(category.categoryId);
          const Fold = closed ? ChevronRight : ChevronDown;
          return (
            <div key={category.categoryId}>
              <div className="server-row server-category">
                <button
                  type="button"
                  aria-expanded={!closed}
                  onClick={() => toggleCategory(category.categoryId)}
                >
                  <Fold size={14} aria-hidden="true" />
                  <span className="t">{category.name}</span>
                </button>
                {addButton(`${category.name}에 채널 추가`, category.categoryId)}
              </div>
              {!closed && list(inside(category.categoryId))}
            </div>
          );
        })}
      </div>
      {adding !== undefined && data && (
        <ChannelCreateDialog
          serverId={serverId}
          categories={data.categories}
          initialCategory={adding}
          close={() => setAdding(undefined)}
        />
      )}
    </div>
  );
}

function ChannelLink({
  serverId,
  channel,
  onSelect,
}: {
  serverId: string;
  channel: Channel;
  onSelect: () => void;
}) {
  const current = useSelectedChannel().channelId === channel.channelId;
  const link = useRef<HTMLAnchorElement>(null);
  // 화면을 옮기면 메뉴가 맨 위에서 다시 시작해 방금 고른 채널이 가려진다.
  useEffect(() => {
    if (current) link.current?.scrollIntoView?.({ block: "nearest" });
  }, [current]);
  const Icon = channelIcons[channel.type];
  return (
    <Link
      className="sy-item"
      to={channelPath(serverId, channel)}
      ref={link}
      aria-current={current ? "page" : undefined}
      onClick={onSelect}
    >
      <Icon className="ic" aria-hidden="true" />
      <span className="t">{channel.name}</span>
    </Link>
  );
}
