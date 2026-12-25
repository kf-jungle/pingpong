import { Agent } from "../agent/Agent";
import { MiniBar } from "../call/Controls";
import { ChatFeed, Composer } from "../chat/Conversation";
import { TextChannelHeader } from "../../shared/layouts";
import { ServerSidebar } from "../workspace/ServerSidebar";
export function ChatCasualScreen() {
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
            <div className="pg">
              <TextChannelHeader />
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
      <Agent />
    </>
  );
}
