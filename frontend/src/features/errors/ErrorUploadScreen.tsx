import { UploadTray } from "../chat/UploadTray";
import { Agent } from "../agent/Agent";
import { MiniBar } from "../call/Controls";
import { ChatChatList, ChatPageHeader2, ChatWr } from "../../shared/layouts";
import { ServerSidebar } from "../workspace/ServerSidebar";
export function ErrorUploadScreen() {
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
              <ChatPageHeader2 />
              <MiniBar />
              <button type="button" className="pinb">
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#gf834555f8c" />
                </svg>
                <span className="t">
                  <b>오늘 21:00 집합</b>, 로비 채널. 늦으면 여기에 남겨 주세요
                </span>
                <span className="mut">고정한 메시지 보기</span>
              </button>
              <div className="pg-b">
                <div className="tx">
                  <ChatChatList />
                  <div className="cb">
                    <div className="tray">
                      <UploadTray failed />
                    </div>
                    <ChatWr />
                    <p className="cb-n">
                      <svg
                        className="ic"
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                      >
                        <use href="/artwork.svg#gaf9882b168" />
                      </svg>
                      <span>
                        올라간 파일 1개를 보냅니다. 나머지는 다 올라간 뒤에 보낼
                        수 있습니다
                      </span>
                    </p>
                  </div>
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
