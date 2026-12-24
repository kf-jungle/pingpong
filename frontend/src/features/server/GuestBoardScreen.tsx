import { Agent } from "../agent/Agent";
import {
  PartyBoardHeader,
  ServerServerParty,
  ServerServerParty2,
} from "../../shared/layouts";
import { ServerSidebar } from "../workspace/ServerSidebar";
export function GuestBoardScreen() {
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
              <div className="sy-board-body">
                <h2>
                  파티 모집<span>2팀 모집 중</span>
                </h2>
                <div className="server-parties">
                  <ServerServerParty />
                  <ServerServerParty2 />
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
