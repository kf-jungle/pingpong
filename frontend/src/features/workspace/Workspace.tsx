import {
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { createPortal, flushSync } from "react-dom";
import { Link, Navigate, useLocation } from "react-router";
import {
  ArrowLeft,
  Bell,
  Bot,
  CircleUserRound,
  Compass,
  Gamepad2,
  MessageSquare,
  PanelLeft,
  Plus,
  Search,
  ShieldCheck,
  Settings,
  Settings2,
  Users,
} from "lucide-react";
import { useMember } from "../account/account";
import { AgentPanel } from "../agent/AgentPanel";
import { LogoutButton } from "../account/LogoutButton";
import { ChannelPermissions } from "../channel/ChannelPermissions";
import { ChannelPanel } from "../channel/ChannelPanel";
import { ChannelChat, ChatTools } from "../chat/ChannelChat";
import { dmTitle } from "../dm/dmApi";
import { RecentDms } from "../dm/DmList";
import { BlockedNotice, DmNotice, DmRetry, DmTools } from "../dm/DmTools";
import { useDm } from "../dm/useDms";
import { useBlocks } from "../friends/blockApi";
import { useChatTarget } from "./serverRooms";
import { AudioLines } from "lucide-react";
import { Recruitment } from "../party/Recruitment";
import { channelPath, serverPath, useOpenServer } from "../channel/serverApi";
import { ServerChannels } from "../channel/ServerChannels";
import { ServerSwitch } from "../channel/ServerSwitch";
import { GameDirectory } from "../party/GameDirectory";
import { PublicParties } from "../party/PublicParties";
import { ServerCallSlot } from "../room/RoomCallBar";
import { RoomHome } from "../room/RoomHome";
import { useRoomCall } from "../room/roomCall";
import { useRoom } from "../room/useRoom";
import { ActiveRoomHome, RoomView } from "../room/CurrentRoom";
import { useSession } from "../room/session";
import { StatusMenu } from "../presence/StatusMenu";
import { SettingsPanel } from "../settings/SettingsPanel";
import { Panel } from "./Panel";
import { panels, settings } from "./pages";
import "./workspace.css";

const nav = [
  ["search", "대화 찾기", Search],
  ["home", "파티 찾기", Gamepad2],
  ["friends", "친구", Users],
  ["explore", "게임별 서버", Compass],
  ["server-create", "서버 만들기", Plus],
] as const;

const phoneWidth = "(max-width: 760px)";
const isPhone = () => window.matchMedia?.(phoneWidth).matches ?? false;
function watchPhone(changed: () => void) {
  const query = window.matchMedia?.(phoneWidth);
  query?.addEventListener("change", changed);
  return () => query?.removeEventListener("change", changed);
}

export function Workspace({ id, backdrop }: { id: string; backdrop: boolean }) {
  const current = useSession((s) => s.current);
  const member = useMember();
  const activeRoom = useRoom(current);
  const inCall = useRoomCall((s) => !!s.call || s.connecting);
  const { state } = useLocation() as { state: { openMenu?: boolean } | null };
  const [desktopFolded, setDesktopFolded] = useState(false);
  const [phoneFolded, setPhoneFolded] = useState(
    () => !(isPhone() && state?.openMenu),
  );
  const setting = Object.hasOwn(settings, id);
  const title = setting
    ? settings[id as keyof typeof settings]
    : Object.hasOwn(panels, id)
      ? panels[id as keyof typeof panels].title
      : null;
  // 채널 화면은 주소에 서버가 있을 때만 실제 서버를 연다.
  const permissions = id === "channel-settings";
  const opened = useOpenServer(permissions);
  const channelPage = id.startsWith("channel-");
  const server =
    !setting &&
    !backdrop &&
    (channelPage ||
      [
        "server-options",
        "server-invites",
        "roles",
        "glossary",
        "term-add",
        "automod",
        "audit",
        "review",
        "bans",
        "party-board",
        "party-call",
      ].includes(id))
      ? opened
      : null;
  const navigation = useChatTarget(
    id,
    channelPage && !permissions ? server : null,
  );
  const { channel, chat } = navigation;
  const [searchSlot, setSearchSlot] = useState<HTMLDivElement | null>(null);
  const [mentionsFor, setMentionsFor] = useState<string | null>(null);
  const mentionsOnly = !!channel && mentionsFor === channel.channelId;
  if (mentionsFor && !mentionsOnly) setMentionsFor(null);
  const { dm, failed, retry } = useDm(
    navigation.direct ? navigation.channelId : null,
  );
  const blocks = useBlocks(dm?.type === "direct");
  const blocked =
    dm?.type === "direct"
      ? blocks.data?.items.find((person) =>
          dm.members.some((m) => m.userId === person.userId),
        )
      : undefined;
  const heading =
    permissions && server?.channel
      ? server.channel.name + " 채널 권한"
      : channelPage
        ? (server?.channel?.name ?? server?.name ?? title)
        : dm && member
          ? dmTitle(dm, member.userId)
          : title;
  const board = id === "party-board" && !!server;
  const home = id === "home";
  const agentId = useId();
  const agentButton = useRef<HTMLButtonElement>(null);
  const [asking, setAsking] = useState(false);
  // 지금은 방 만들기만 하므로 방을 만들 수 있는 회원의 홈에만 둔다.
  const agent = id === "home" && !backdrop && !current && member;
  const phone = useSyncExternalStore(watchPhone, isPhone);
  const folded = phone ? phoneFolded : desktopFolded;
  const setFolded = phone ? setPhoneFolded : setDesktopFolded;
  useEffect(() => {
    if (heading && !backdrop) document.title = heading + " · PingPong";
  }, [heading, backdrop]);
  if (navigation.redirect)
    return <Navigate replace to={navigation.redirect} state={state} />;
  if (!title) return <Navigate to="/" replace />;
  return (
    <div
      className={
        "sc t-b v2 sy-ui" +
        (folded ? " sy-fold" : "") +
        (agent && asking ? " ai-open" : "")
      }
      // 휴대폰에서는 AI 창이 화면을 모두 덮는다. 가려진 홈으로 초점이 넘어가지 않게 한다.
      inert={!!agent && asking && phone}
      data-screen={id}
      data-edge="none"
      data-bt="fill"
      data-tex="-"
      data-ls="card"
      data-fd="fill"
      data-fl="top"
      data-ph="left"
    >
      <div className="gd web-grid">
        <section
          className="rg t-n vt"
          data-k={setting ? "st.hub" : "ch.hub"}
          data-r="서버와 채널"
          style={{ gridArea: "s" }}
        >
          <div className="in">
            <aside className="sy-side">
              <div className="sy-server">
                {member && !setting ? (
                  <ServerSwitch
                    // 뒤로 가기로 서버가 바뀌어도 열려 있던 목록을 닫는다.
                    key={server?.serverId}
                    current={server}
                  />
                ) : (
                  <Link
                    to={
                      current
                        ? "/rooms/current"
                        : member
                          ? "/screens/home"
                          : "/screens/login"
                    }
                    className="web-logo"
                  >
                    <img
                      className="sy-mark"
                      src="/pingpong.svg"
                      alt="PingPong"
                    />
                    <b className="t">PingPong</b>
                  </Link>
                )}
                <button
                  type="button"
                  className="sy-icon"
                  aria-label="사이드바 접기"
                  onClick={() => setFolded(true)}
                >
                  <PanelLeft size={20} />
                </button>
              </div>
              {setting ? (
                <nav className="sy-tree sy-settings-nav" aria-label="설정">
                  {Object.entries(settings).map(([key, label]) => (
                    <Link
                      key={key}
                      to={"/screens/" + key}
                      className="sy-item"
                      aria-current={key === id ? "page" : undefined}
                    >
                      {label}
                    </Link>
                  ))}
                  <Link className="sy-item" to="/screens/set-myvoice">
                    내 목소리
                  </Link>
                </nav>
              ) : member && server ? (
                <ServerChannels
                  showParties={!folded}
                  // 서버를 바꾸면 열려 있던 채널 추가 창을 닫는다.
                  key={server.serverId}
                  serverId={server.serverId}
                  currentId={
                    channelPage ? server.channel?.channelId : undefined
                  }
                  onSelect={() => setPhoneFolded(true)}
                />
              ) : (
                <nav className="sy-tree" aria-label="메뉴">
                  {!current && (
                    <Link className="sy-item" to="/rooms/new">
                      <Plus className="ic" />
                      임시방 만들기
                    </Link>
                  )}
                  {nav.map(([key, label, Icon]) => (
                    <Link
                      className="sy-item"
                      key={key}
                      to={"/screens/" + key}
                      aria-current={key === id ? "page" : undefined}
                    >
                      <Icon className="ic" />
                      {label}
                    </Link>
                  ))}
                  <h3>개인 대화</h3>
                  {member && (
                    <RecentDms
                      userId={member.userId}
                      currentId={
                        navigation.direct ? navigation.channelId : null
                      }
                      onSelect={() => setPhoneFolded(true)}
                    />
                  )}
                  <Link
                    className="sy-item"
                    to="/screens/dm"
                    aria-current={
                      id === "dm" && !navigation.direct ? "page" : undefined
                    }
                    onClick={() => setPhoneFolded(true)}
                  >
                    <MessageSquare className="ic" />
                    모든 대화
                  </Link>
                  <Link
                    className="sy-item"
                    to="/screens/dm-group"
                    aria-current={id === "dm-group" ? "page" : undefined}
                  >
                    <Users className="ic" />
                    그룹 대화 만들기
                  </Link>
                </nav>
              )}
              {current && id === "home" && !backdrop ? (
                <div id="temporary-room-dock" />
              ) : current &&
                member &&
                server &&
                !folded &&
                activeRoom &&
                inCall ? (
                <ServerCallSlot>
                  <RoomView
                    key={current.roomId}
                    room={activeRoom}
                    session={current}
                    home={false}
                    sidebar
                  />
                </ServerCallSlot>
              ) : (
                <div className="web-account">
                  {current &&
                    member &&
                    (server && !folded ? (
                      <ServerCallSlot />
                    ) : (
                      <Link className="web-return" to="/rooms/current">
                        방으로 돌아가기
                      </Link>
                    ))}
                  {member ? (
                    <>
                      <div className="web-me">
                        <Link to="/screens/set-profile">
                          <CircleUserRound size={24} />
                          <span className="t">
                            {member.nickname}#{member.tag}
                          </span>
                        </Link>
                        <StatusMenu />
                      </div>
                      <LogoutButton icon />
                    </>
                  ) : (
                    <Link to={current ? "/rooms/current" : "/screens/login"}>
                      <CircleUserRound size={24} />
                      {current ? "방으로 돌아가기" : "로그인"}
                    </Link>
                  )}
                  <Link
                    className="sy-icon"
                    aria-label="설정"
                    to="/screens/set-profile"
                  >
                    <Settings size={21} />
                  </Link>
                </div>
              )}
            </aside>
          </div>
        </section>
        <section
          className="rg t-m sqr"
          data-k="pg.main"
          data-r="본문"
          style={{ gridArea: "m" }}
        >
          <div className="in">
            <main className="pg">
              <header className="ph sy-page-head">
                <button
                  type="button"
                  aria-label="사이드바 열기"
                  className="sy-icon sy-open"
                  onClick={() => setFolded(false)}
                >
                  <PanelLeft size={22} />
                </button>
                <div className="ph-t">
                  {(board || permissions) && server && (
                    <Link
                      className="sy-icon"
                      aria-label="이전 채널로 돌아가기"
                      replace
                      to={
                        server.channel
                          ? channelPath(server.serverId, server.channel)
                          : serverPath(server.serverId)
                      }
                    >
                      <ArrowLeft size={20} />
                    </Link>
                  )}
                  {home && <Gamepad2 className="ic" />}
                  {id === "explore" && <Compass className="ic" />}
                  {chat && <MessageSquare className="ic" aria-hidden="true" />}
                  {channelPage && server?.channel?.type === "voice" && (
                    <AudioLines className="ic" aria-hidden="true" />
                  )}
                  <h1 title={heading ?? undefined}>{heading}</h1>
                </div>
                <div className="ph-x">
                  {agent && (
                    <button
                      type="button"
                      className="ai-toggle"
                      ref={agentButton}
                      aria-expanded={asking}
                      aria-controls={asking ? agentId : undefined}
                      onClick={() => setAsking(!asking)}
                    >
                      <Bot size={18} aria-hidden="true" />
                      AI
                    </button>
                  )}
                  {/* 와이어프레임 공통 모양(.sc)이 섞이지 않게 body에 그린다. */}
                  {agent &&
                    asking &&
                    createPortal(
                      <AgentPanel
                        id={agentId}
                        member={agent}
                        close={() => {
                          flushSync(() => setAsking(false));
                          agentButton.current?.focus();
                        }}
                      />,
                      document.body,
                    )}
                  {chat &&
                    server?.owner &&
                    !server.failed &&
                    server.channel && (
                      <Link
                        className="ib"
                        aria-label={server.channel.name + " 권한 설정"}
                        title="채널 권한 설정"
                        to={
                          "/screens/channel-settings?" +
                          new URLSearchParams({
                            server_id: server.serverId,
                            channel_id: server.channel.channelId,
                          })
                        }
                      >
                        <ShieldCheck size={19} aria-hidden="true" />
                      </Link>
                    )}
                  {channel && (
                    <ChatTools
                      key={channel.channelId}
                      selected={channel}
                      mentionsOnly={mentionsOnly}
                      toggle={() =>
                        setMentionsFor(
                          mentionsOnly ? null : (channel.channelId ?? null),
                        )
                      }
                    />
                  )}
                  {(chat || navigation.direct) && (
                    <div className="chat-toolbar" ref={setSearchSlot} />
                  )}
                  {dm && member && (
                    <DmTools
                      key={dm.channelId}
                      dm={dm}
                      userId={member.userId}
                    />
                  )}
                  {failed && <DmRetry retry={retry} />}
                  {chat ? (
                    <Link
                      className="ib"
                      aria-label="채널 알림 설정"
                      title="알림 설정"
                      to="/screens/set-notify"
                    >
                      <Settings2 size={19} />
                    </Link>
                  ) : (
                    !navigation.direct && (
                      <>
                        <Link
                          className="ib"
                          aria-label="친구"
                          to="/screens/friends"
                        >
                          <Users size={20} />
                        </Link>
                        <Link
                          className="ib"
                          aria-label="알림 설정"
                          title="알림 설정"
                          to="/screens/set-notify"
                        >
                          <Bell size={20} />
                        </Link>
                        <Link
                          className="ib"
                          aria-label="사용자 설정"
                          to="/screens/set-profile"
                        >
                          <Settings size={20} />
                        </Link>
                      </>
                    )
                  )}
                </div>
              </header>
              {home ? (
                <>
                  {current && !backdrop && <ActiveRoomHome session={current} />}
                  {member && !current && !backdrop && <PublicParties />}
                  <div className="mk2 directory-intro home-party">
                    <div>
                      <h2>게임 서버</h2>
                      <p className="mut">
                        게임을 선택해 임시방을 만들거나 초대로 입장하세요.
                      </p>
                    </div>
                    {!current && <RoomHome />}
                  </div>
                  <GameDirectory />
                </>
              ) : board && server && member && server.name && !server.failed ? (
                <Recruitment
                  key={member.userId + ":" + server.serverId}
                  server={server}
                />
              ) : setting ? (
                <SettingsPanel id={id as keyof typeof settings} />
              ) : permissions ? (
                <ChannelPermissions server={server} />
              ) : chat || (navigation.direct && member) ? (
                <ChannelChat
                  title={heading ?? undefined}
                  nav={navigation}
                  searchSlot={searchSlot}
                  mentionsOnly={mentionsOnly}
                  showAll={() => setMentionsFor(null)}
                  closed={blocked && <BlockedNotice person={blocked} />}
                />
              ) : server && channelPage ? (
                <ChannelPanel {...server} />
              ) : (
                <Panel
                  id={id as keyof typeof panels}
                  serverId={server?.serverId}
                />
              )}
              <DmNotice />
            </main>
          </div>
        </section>
      </div>
    </div>
  );
}
