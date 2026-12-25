import { Agent } from "../agent/Agent";
import {
  AudioMode,
  CallHeader,
  FoldedControls,
  Participants,
} from "../call/Controls";
import { Transcript } from "../call/Transcript";
import { SideChat } from "../chat/Conversation";
import { ServerSidebar } from "../workspace/ServerSidebar";
export function RoomChatScreen() {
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
        <div
          className="rg mn t-m"
          style={{
            gridRowStart: "m",
            gridColumnStart: "m",
            gridRowEnd: "m",
            gridColumnEnd: "m",
          }}
        >
          <div
            className="gd"
            style={{
              gridTemplateColumns: "minmax(0px, 1fr)",
              gridTemplateRows: "76px 94px minmax(0px, 1fr) 86px",
              gridTemplateAreas: '"h" "p" "c" "k"',
            }}
          >
            <section
              className="rg t-m"
              data-k="hd.session"
              data-r="통화 헤더"
              style={{
                gridRowStart: "h",
                gridColumnStart: "h",
                gridRowEnd: "h",
                gridColumnEnd: "h",
              }}
            >
              <div className="in">
                <CallHeader />
              </div>
            </section>
            <section
              className="rg t-m"
              data-k="pp.members"
              data-r="참여자"
              style={{
                gridRowStart: "p",
                gridColumnStart: "p",
                gridRowEnd: "p",
                gridColumnEnd: "p",
              }}
            >
              <div className="in">
                <Participants />
              </div>
            </section>
            <section
              className="rg t-m"
              data-k="cp.script"
              data-r="실시간 통역"
              style={{
                gridRowStart: "c",
                gridColumnStart: "c",
                gridRowEnd: "c",
                gridColumnEnd: "c",
              }}
            >
              <div className="in">
                <div className="rev-conversation">
                  <section className="sy-script">
                    <header>
                      <h2>실시간 통역</h2>
                      <AudioMode />
                    </header>
                    <Transcript />
                  </section>
                  <SideChat />
                </div>
              </div>
            </section>
            <section
              className="rg t-m"
              data-k="ct.controls"
              data-r="통화 제어"
              style={{
                gridRowStart: "k",
                gridColumnStart: "k",
                gridRowEnd: "k",
                gridColumnEnd: "k",
              }}
            >
              <div className="in">
                <FoldedControls />
              </div>
            </section>
          </div>
        </div>
      </div>
      <Agent />
    </>
  );
}
