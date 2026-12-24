import { Agent } from "../agent/Agent";
import {
  AudioMode,
  CallHeader,
  FoldedControls,
  Participants,
} from "../call/Controls";
import { Transcript } from "../call/Transcript";
import { ServerSidebar } from "../workspace/ServerSidebar";
export function CallFallbackScreen() {
  return (
    <>
      <div className="ban">
        <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
          <use href="/artwork.svg#gfdad0b8ebc" />
        </svg>
        <span className="grow">
          통역이 멈춰 원음을 들려주고 있습니다. 통화는 이어집니다.
        </span>
        <button className="btn pri" type="button" data-go="party-call">
          <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
            <use href="/artwork.svg#g0280e58ee7" />
          </svg>
          통역 다시 시도
        </button>
      </div>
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
                      <span className="mut">원음</span>
                      <AudioMode />
                    </header>
                    <Transcript />
                  </section>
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
