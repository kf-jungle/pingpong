import { useEffect, useState } from "react";
import { Link, Navigate } from "react-router";
import {
  Bell,
  CircleUserRound,
  Compass,
  Gamepad2,
  House,
  MessageSquare,
  PanelLeft,
  Plus,
  Search,
  Settings,
  Users,
} from "lucide-react";
import { GameDirectory } from "../party/GameDirectory";
import { RoomHome } from "../room/RoomHome";
import { ActiveRoomHome } from "../room/CurrentRoom";
import { useSession } from "../room/session";
import { SettingsPanel } from "../settings/SettingsPanel";
import { Panel } from "./Panel";
import { panels, settings } from "./pages";
import "./workspace.css";

const nav = [
  ["home", "파티 찾기", Gamepad2],
  ["search", "대화 찾기", Search],
  ["friends", "친구", Users],
  ["explore", "게임별 서버", Compass],
  ["server-create", "서버 만들기", Plus],
] as const;

export function Workspace({ id, backdrop }: { id: string; backdrop: boolean }) {
  const current = useSession((s) => s.current);
  const [folded, setFolded] = useState(
    () => window.matchMedia?.("(max-width: 760px)").matches ?? false,
  );
  const setting = Object.hasOwn(settings, id);
  const title = setting
    ? settings[id as keyof typeof settings]
    : Object.hasOwn(panels, id)
      ? panels[id as keyof typeof panels].title
      : null;
  const directory = id === "home" || id === "explore";
  useEffect(() => {
    if (title && !backdrop) document.title = title + " · PingPong";
  }, [title, backdrop]);
  if (!title) return <Navigate to="/" replace />;
  return (
    <div
      className={"sc t-b v2 sy-ui" + (folded ? " sy-fold" : "")}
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
                <Link to="/screens/home" className="web-logo">
                  <img className="sy-mark" src="/pingpong.svg" alt="PingPong" />
                  <b className="t">홈</b>
                </Link>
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
                  <Link className="sy-item" to="/screens/home">
                    <House className="ic" />
                    홈으로
                  </Link>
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
              ) : (
                <nav className="sy-tree" aria-label="홈">
                  <Link className="sy-item" to="/rooms/new">
                    <Plus className="ic" />
                    파티 만들기
                  </Link>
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
                  <Link className="sy-item" to="/screens/dm">
                    <MessageSquare className="ic" />
                    메시지
                  </Link>
                  <Link className="sy-item" to="/screens/dm-group">
                    <Users className="ic" />
                    그룹 대화 만들기
                  </Link>
                  <h3>서버</h3>
                  <Link className="sy-item" to="/screens/party-board">
                    <Gamepad2 className="ic" />
                    파티 모집
                  </Link>
                  <Link className="sy-item" to="/screens/channel-text">
                    <MessageSquare className="ic" />
                    텍스트 채널
                  </Link>
                </nav>
              )}
              {current && id === "home" && !backdrop ? (
                <div id="temporary-room-dock" />
              ) : (
                <div className="web-account">
                  <Link to={current ? "/rooms/current" : "/screens/login"}>
                    <CircleUserRound size={24} />
                    {current ? "방으로 돌아가기" : "로그인"}
                  </Link>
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
                  {directory && <Gamepad2 className="ic" />}
                  <h1>{title}</h1>
                </div>
                <div className="ph-x">
                  <Link className="ib" aria-label="친구" to="/screens/friends">
                    <Users size={20} />
                  </Link>
                  <Link
                    className="ib"
                    aria-label="알림 설정"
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
                </div>
              </header>
              {directory ? (
                <>
                  {current && !backdrop && id === "home" && (
                    <ActiveRoomHome session={current} />
                  )}
                  <div className="mk2 directory-intro home-party">
                    <div>
                      <h2>게임 서버</h2>
                      <p className="mut">
                        게임을 선택해 파티방을 만들거나 초대로 입장하세요.
                      </p>
                    </div>
                    {!current && <RoomHome />}
                  </div>
                  <GameDirectory />
                </>
              ) : setting ? (
                <SettingsPanel id={id as keyof typeof settings} />
              ) : (
                <Panel id={id as keyof typeof panels} />
              )}
            </main>
          </div>
        </section>
      </div>
    </div>
  );
}
