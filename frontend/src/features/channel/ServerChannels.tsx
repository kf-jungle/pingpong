import { useDisplay } from "../../shared/display/language";
import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronRight, Plus } from "lucide-react";
import { Link } from "react-router";
import { useMember } from "../account/account";
import { toggleCategory, useCategoryFolds } from "./categoryFolds";
import { ChannelCreateDialog } from "./ChannelCreateDialog";
import { ChannelMenu } from "./ChannelMenu";
import { channelIcons } from "./channelIcons";
import { PartySidebar, ChannelPeople } from "./PartySidebar";
import { Retry } from "./Retry";
import { recruiting, channelPath, useServer, type Channel } from "./serverApi";
import "./servers.css";

/** 왼쪽 메뉴에 한 서버의 채널을 카테고리별로 보여 준다. */
export function ServerChannels({
  serverId,
  currentId,
  showParties,
  onSelect,
}: {
  serverId: string;
  currentId: string | undefined;
  showParties: boolean;
  onSelect: () => void;
}) {
  const { t: tr } = useDisplay();
  const member = useMember();
  const server = useServer(serverId);
  const { data } = server;
  const folded = useCategoryFolds((s) => s.folded);
  // undefined면 창을 닫은 상태다. null은 카테고리 없이 추가한다.
  const [adding, setAdding] = useState<string | null>();
  // 권한을 잃으면 창도 닫는다. 남겨 두면 다시 볼 수 있게 됐을 때 저절로 열린다.
  if (adding !== undefined && !data?.canCreateChannel) setAdding(undefined);
  const list = (categoryId: string | null) => {
    const channels =
      data?.channels.filter((channel) => channel.categoryId === categoryId) ??
      [];
    return (
      channels.length > 0 && (
        <ul>
          {channels.map((channel) => (
            <li key={channel.channelId}>
              <div className="channel-row">
                <ChannelLink
                  serverId={serverId}
                  channel={channel}
                  current={channel.channelId === currentId}
                  instant={!!data?.voiceRoomsEnabled}
                  onSelect={onSelect}
                />
                {data?.canManageChannels && (
                  <ChannelMenu
                    serverId={serverId}
                    channel={channel}
                    current={channel.channelId === currentId}
                    owner={data.server.ownerUserId === member?.userId}
                    onSelect={onSelect}
                  />
                )}
              </div>
              {channel.voiceRoom && <ChannelPeople channel={channel} />}
            </li>
          ))}
        </ul>
      )
    );
  };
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
    <div className="sy-tree server-tree">
      {showParties && data && !server.failed && (
        <PartySidebar
          channels={data.voiceRoomsEnabled ? data.channels : undefined}
          onSelect={onSelect}
        />
      )}
      <nav aria-label={tr("서버 채널")}>
        <h3>
          {tr("채널")}
          {addButton("채널 추가", null)}
        </h3>
        {server.isPending && <p role="status">{tr("불러오는 중…")}</p>}
        {(server.denied || server.failed) && (
          <Retry
            text={
              server.denied
                ? tr("이 서버를 볼 수 없어요.")
                : tr("채널을 불러오지 못했어요.")
            }
            retry={() => void server.refetch()}
          />
        )}
        {data?.channels.length === 0 && data.categories.length === 0 && (
          <p>{tr("아직 채널이 없어요.")}</p>
        )}
        {list(null)}
        {data?.categories.map(({ categoryId, name }) => {
          const closed = folded.includes(categoryId);
          const Fold = closed ? ChevronRight : ChevronDown;
          return (
            <div key={categoryId}>
              <div className="server-category">
                <button
                  type="button"
                  aria-expanded={!closed}
                  onClick={() => toggleCategory(categoryId)}
                >
                  <Fold size={14} aria-hidden="true" />
                  <span className="t">{name}</span>
                </button>
                {addButton(`${name}에 채널 추가`, categoryId)}
              </div>
              {!closed && list(categoryId)}
            </div>
          );
        })}
        {adding !== undefined && data && (
          <ChannelCreateDialog
            serverId={serverId}
            categories={data.categories}
            initialCategory={adding}
            close={() => setAdding(undefined)}
          />
        )}
      </nav>
    </div>
  );
}

function ChannelLink({
  serverId,
  channel,
  current,
  instant,
  onSelect,
}: {
  serverId: string;
  channel: Channel;
  current: boolean;
  instant: boolean;
  onSelect: () => void;
}) {
  const { t: tr } = useDisplay();
  const link = useRef<HTMLAnchorElement>(null);
  // 화면을 옮기면 메뉴가 맨 위에서 다시 시작해 방금 고른 채널이 가려진다.
  useEffect(() => {
    if (current) link.current?.scrollIntoView?.({ block: "nearest" });
  }, [current]);
  const Icon = channelIcons[channel.type];
  const voice = channel.type === "voice" && (channel.participants ?? 0) > 0;
  const languages = [...new Set(channel.langs)].join(" · ").toUpperCase();
  return (
    <Link
      className="sy-item"
      to={channelPath(serverId, channel)}
      state={
        instant && channel.type === "voice"
          ? {
              openVoice: {
                serverId,
                channelId: channel.channelId,
                expectedRoomId: channel.voiceRoom?.roomId,
              },
            }
          : undefined
      }
      aria-description={
        channel.type === "announcement"
          ? tr("공지 채널")
          : channel.type === "text"
            ? tr("채팅 채널")
            : tr("음성 채널")
      }
      ref={link}
      aria-current={current ? "page" : undefined}
      onClick={onSelect}
    >
      <Icon className="ic" aria-hidden="true" />
      <span className="t" title={channel.name}>
        {channel.name}
        {voice && !channel.voiceRoom && languages && (
          <small className="channel-languages">{languages}</small>
        )}
      </span>
      {channel.type === "text" && channel.name === "파티 모집" && (
        <small className="channel-kind">{tr("채팅")}</small>
      )}
      {recruiting(channel) && (
        <small className="party-open">{tr("모집 중")}</small>
      )}
      {voice && (
        <span className="sy-num">
          {channel.participants}
          {channel.voiceRoom?.capacity
            ? "/" + channel.voiceRoom.capacity
            : tr("명")}
        </span>
      )}
    </Link>
  );
}
