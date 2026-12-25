import { MiniBar } from "../call/Controls";
import { ChatFeed, Composer } from "../chat/Conversation";
import { ChatPageHeader } from "../../shared/layouts";
import { ServerSidebar } from "../workspace/ServerSidebar";
export function TextNewScreen() {
  return (
    <>
      <div
        className="gd"
        style={{
          gridTemplateColumns: "272px minmax(0px, 1fr)",
          gridTemplateRows: "minmax(0px, 1fr)",
          gridTemplateAreas: '"s m"',
        }}
        inert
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
            <div className="pg">
              <ChatPageHeader />
              <MiniBar />
              <div className="pg-b">
                <div className="tx">
                  <ChatFeed />
                  <Composer kind="text" />
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>
      <div className="pp-floater t-r" inert>
        <button
          type="button"
          className="pp-launch"
          data-pp="agent"
          aria-label="PingPong AI 열기"
          title="PingPong AI · F7"
          aria-haspopup="dialog"
          aria-expanded="false"
          aria-keyshortcuts="F7"
        >
          <svg
            className="pp-robot"
            viewBox="0 0 28 28"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <use href="/artwork.svg#ga4ac249f42" />
          </svg>
        </button>
      </div>
      <div className="sy-layer">
        <section
          className="sy-drawer t-r"
          role="dialog"
          aria-modal="true"
          aria-label="새 채팅방 만들기"
        >
          <header>
            <h2>새 채팅방 만들기</h2>
            <button
              type="button"
              className="sy-icon"
              data-ui="close"
              aria-label="닫기"
              title="닫기"
            >
              <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                <use href="/artwork.svg#ga233ce88ca" />
              </svg>
            </button>
          </header>
          <div className="sy-drawer-body">
            <form className="sy-form" data-form="create-chat">
              <label>
                채팅방 이름
                <input
                  name="channel"
                  autoComplete="off"
                  placeholder="예: 자유 대화"
                  maxLength={24.0}
                  required
                  defaultValue=""
                />
              </label>
              <span className="sy-feedback" role="alert" />
              <button type="submit" className="btn pri">
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#gf1600a2ef8" />
                </svg>
                채팅방 만들기
              </button>
            </form>
          </div>
        </section>
      </div>
    </>
  );
}
