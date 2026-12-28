import { ChevronDown, Clock3, Gamepad2, Plus } from "lucide-react";
import { Link } from "react-router";
import { useEffect, useId, useState, type CSSProperties } from "react";
import { CallCorner, MiniBar } from "../../features/call/Controls";
import { ChatServerMenu } from "./chat";
import { PartyBoard } from "../../features/party/PartyBoard";
import { PartyBoardHeader } from "./server";
import { ServerSidebar } from "../../features/workspace/ServerSidebar";

function FindParty({ target }: { target?: string }) {
  return (
    <button
      type="button"
      className="sy-item"
      data-go="home"
      popoverTarget={target}
      popoverTargetAction={target ? "hide" : undefined}
    >
      <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
        <use href="/artwork.svg#ge5c7a0ac8a" />
      </svg>
      파티 찾기
    </button>
  );
}

function PartyMenu() {
  const id = useId();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    // 브라우저가 팝오버를 닫을 때 홈의 Esc 뒤로 가기까지 실행되지 않게 한다.
    function handleEscape(event: KeyboardEvent) {
      if (event.key === "Escape") event.stopPropagation();
    }
    document.addEventListener("keydown", handleEscape);
    return () => document.removeEventListener("keydown", handleEscape);
  }, [open]);
  return (
    <>
      <button
        type="button"
        className="sy-item home-party-toggle"
        popoverTarget={id}
        aria-controls={id}
        aria-expanded={open}
      >
        <Gamepad2 className="ic" aria-hidden="true" />
        파티
        <ChevronDown
          className="home-party-arrow"
          size={18}
          aria-hidden="true"
        />
      </button>
      <div
        className="sy-menu home-party-menu"
        popover="auto"
        id={id}
        onBeforeToggle={(event) => setOpen(event.newState === "open")}
      >
        <Link
          className="sy-item home-create"
          to="/rooms/new"
          aria-haspopup="dialog"
        >
          <Clock3 className="ic" aria-hidden="true" />
          파티 만들기
          <Plus className="home-create-plus" size={16} aria-hidden="true" />
        </Link>
        <FindParty target={id} />
      </div>
    </>
  );
}

export function PartyRegion({
  home = false,
  inRoom = false,
}: {
  home?: boolean;
  inRoom?: boolean;
}) {
  return (
    <>
      <section
        className="rg t-n vt"
        data-k="ch.hub"
        data-r="서버와 채널"
        style={{
          gridRowStart: "s",
          gridColumnStart: "s",
          gridRowEnd: "s",
          gridColumnEnd: "s",
        }}
      >
        <div className="in">
          <aside className="sy-side">
            <div className="sy-server">
              <button
                type="button"
                data-ui="servers"
                aria-expanded="false"
                aria-label="서버 전환, 홈"
              >
                <img className="sy-mark" src="/pingpong.svg" alt="PingPong" />
                <b className="t">홈</b>
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#ge28539fde2" />
                </svg>
              </button>
              <button
                type="button"
                className="sy-icon"
                data-ui="fold"
                aria-label="사이드바 접기"
                title="사이드바 접기"
              >
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#g6d1ee012bc" />
                </svg>
              </button>
            </div>
            <ChatServerMenu />
            <nav className="sy-tree" aria-label="홈">
              {home ? <PartyMenu /> : <FindParty />}
              <button type="button" className="sy-item" data-go="search">
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#g9209ec9a2a" />
                </svg>
                대화 찾기
              </button>
              <button type="button" className="sy-item" data-go="friends">
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#ga96d0c3a68" />
                </svg>
                친구
              </button>
              <button type="button" className="sy-item" data-go="explore">
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#g39194eed8c" />
                </svg>
                게임별 서버
              </button>
              <button type="button" className="sy-item" data-go="server-create">
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#gf1600a2ef8" />
                </svg>
                서버 만들기
              </button>
              <h3>개인 대화</h3>
              <button
                type="button"
                className="ch1 dmr"
                data-peer="alex"
                data-go="dm"
              >
                <span className="av a32">
                  <i style={{ "--h": "var(--hue-3)" } as CSSProperties}>
                    <svg viewBox="0 0 40 40" aria-hidden="true">
                      <use href="/artwork.svg#g34ac75384b" />
                    </svg>
                  </i>
                  <span className="st game" />
                </span>
                <span className="nm">
                  <span className="t">Alex</span>
                  <span className="mut t">게임 중</span>
                </span>
              </button>
              <button type="button" className="ch1 dmr" data-go="dm-group">
                <span className="av a32 grp">
                  <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                    <use href="/artwork.svg#ga96d0c3a68" />
                  </svg>
                </span>
                <span className="nm">
                  <span className="t">주말 스쿼드</span>
                  <span className="mut t">4명</span>
                </span>
              </button>
              <button
                type="button"
                className="ch1 dmr"
                data-peer="haru"
                data-go="dm"
              >
                <span className="av a32">
                  <i style={{ "--h": "var(--hue-1)" } as CSSProperties}>
                    <svg viewBox="0 0 40 40" aria-hidden="true">
                      <use href="/artwork.svg#g843f3160f8" />
                    </svg>
                  </i>
                  <span className="st on" />
                </span>
                <span className="nm">
                  <span className="t">Haruto</span>
                  <span className="mut t">로비</span>
                </span>
              </button>
              <button type="button" className="ch1 dmr" data-go="dm-warning">
                <span className="av a32">
                  <i style={{ "--h": "var(--hue-3)" } as CSSProperties}>
                    <svg viewBox="0 0 40 40" aria-hidden="true">
                      <use href="/artwork.svg#ga4db0d41ca" />
                    </svg>
                  </i>
                </span>
                <span className="nm">
                  <span className="t">PUBG_Event_KR</span>
                  <span className="mut t">모르는 사람</span>
                </span>
                <span className="cnt">1</span>
              </button>
            </nav>
            {inRoom ? <div id="temporary-room-dock" /> : <CallCorner />}
          </aside>
        </div>
      </section>
    </>
  );
}
export function PartyBoardLayout() {
  return (
    <>
      <div
        className="gd"
        style={{
          gridTemplateColumns: "272px minmax(0px, 1fr)",
          gridTemplateRows: "minmax(0px, 1fr)",
          gridTemplateAreas: '"s m"',
        }}
      >
        <section
          className="rg t-n vt"
          data-k="ch.hub"
          data-r="서버와 채널"
          style={{
            gridRowStart: "s",
            gridColumnStart: "s",
            gridRowEnd: "s",
            gridColumnEnd: "s",
          }}
        >
          <div className="in">
            <ServerSidebar />
          </div>
        </section>
        <section
          className="rg t-m sqr"
          data-k="pg.main"
          data-r="본문"
          style={{
            gridRowStart: "m",
            gridColumnStart: "m",
            gridRowEnd: "m",
            gridColumnEnd: "m",
          }}
        >
          <div className="in">
            <div className="pg sy-board">
              <PartyBoardHeader />
              <MiniBar />
              <PartyBoard />
            </div>
          </div>
        </section>
      </div>
    </>
  );
}
export function PartyDialogLayout() {
  return (
    <>
      <div
        className="gd"
        style={{
          gridTemplateColumns: "272px minmax(0px, 1fr)",
          gridTemplateRows: "minmax(0px, 1fr)",
          gridTemplateAreas: '"s m"',
        }}
      >
        <section
          className="rg t-n vt"
          data-k="ch.hub"
          data-r="서버와 채널"
          style={{
            gridRowStart: "s",
            gridColumnStart: "s",
            gridRowEnd: "s",
            gridColumnEnd: "s",
          }}
        >
          <div className="in">
            <ServerSidebar />
          </div>
        </section>
        <section
          className="rg t-m sqr"
          data-k="pg.main"
          data-r="본문"
          style={{
            gridRowStart: "m",
            gridColumnStart: "m",
            gridRowEnd: "m",
            gridColumnEnd: "m",
          }}
        >
          <div className="in">
            <div className="pg sy-board">
              <PartyBoardHeader />
              <PartyBoard />
            </div>
          </div>
        </section>
      </div>
    </>
  );
}
export function PartyPageHeader() {
  return (
    <>
      <header className="ph sy-page-head">
        <button
          type="button"
          className="sy-icon sy-open"
          data-ui="fold"
          aria-label="사이드바 열기"
          title="사이드바 열기"
        >
          <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
            <use href="/artwork.svg#g380a0dac06" />
          </svg>
        </button>
        <div className="ph-t">
          <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
            <use href="/artwork.svg#g4b74248cab" />
          </svg>
          <h1>스쿼드 1</h1>
          <span className="mut t">정원 4명, 배틀그라운드</span>
        </div>
        <div className="ph-x">
          <button
            className="ib"
            type="button"
            aria-label="채널 설정"
            data-go="channel-settings"
          >
            <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
              <use href="/artwork.svg#g1fe29a4cd7" />
            </svg>
          </button>
        </div>
        <PartyAccountTools />
      </header>
    </>
  );
}
export function InviteMemberList() {
  return (
    <>
      <ul className="ls ivl">
        <li className="li">
          <span className="av a32">
            <i style={{ "--h": "var(--hue-2)" } as CSSProperties}>
              <svg viewBox="0 0 40 40" aria-hidden="true">
                <use href="/artwork.svg#g2738321280" />
              </svg>
            </i>
          </span>
          <div className="grow">
            <p className="t str">서아</p>
            <p className="t sm mut">온라인</p>
          </div>
          <span className="lang" data-l="KO">
            KO
          </span>
          <button className="btn" type="button">
            초대
          </button>
        </li>
        <li className="li">
          <span className="av a32">
            <i style={{ "--h": "var(--hue-5)" } as CSSProperties}>
              <svg viewBox="0 0 40 40" aria-hidden="true">
                <use href="/artwork.svg#g6df2d0b1a3" />
              </svg>
            </i>
            <span className="st idle" />
          </span>
          <div className="grow">
            <p className="t str">Mia</p>
            <p className="t sm mut">자리 비움 12분째</p>
          </div>
          <span className="lang" data-l="EN">
            EN
          </span>
          <button className="btn" type="button">
            초대
          </button>
        </li>
      </ul>
    </>
  );
}
export function PartyAccountTools() {
  return (
    <>
      <div className="sy-account">
        <button
          type="button"
          className="sy-icon"
          data-ui="terms"
          aria-label="용어집"
          title="용어집"
        >
          <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
            <use href="/artwork.svg#g10dd00d9b1" />
          </svg>
        </button>
        <div className="account-fold">
          <button
            type="button"
            className="sy-icon"
            data-ui="settings"
            aria-label="설정"
            title="설정"
          >
            <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
              <use href="/artwork.svg#g1fe29a4cd7" />
            </svg>
          </button>
          <button
            type="button"
            className="mst sy-me"
            aria-label="내 상태 바꾸기"
            aria-haspopup="dialog"
            aria-expanded="false"
            data-go="status-menu"
          >
            <span className="av a40">
              <i style={{ "--h": "var(--hue-0)" } as CSSProperties}>
                <svg viewBox="0 0 40 40" aria-hidden="true">
                  <use href="/artwork.svg#g41c20931cc" />
                </svg>
              </i>
              <span className="st game" />
            </span>
          </button>
        </div>
      </div>
    </>
  );
}
