import type { CSSProperties } from "react";
import { Agent } from "../agent/Agent";
import { VoiceRoomLayout } from "../../shared/layouts";
export function DesktopScreen() {
  return (
    <>
      <div className="dk">
        <div
          className="dk-w t-m"
          style={{
            left: "36px",
            top: "32px",
            width: "1080px",
            height: "707px",
          }}
        >
          <header className="wt">
            PingPong
            <span className="rw">
              <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                <use href="/artwork.svg#g8245611f46" />
              </svg>
              <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                <use href="/artwork.svg#g26e08e6e00" />
              </svg>
              <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                <use href="/artwork.svg#ga233ce88ca" />
              </svg>
            </span>
          </header>
          <div className="dk-in">
            <VoiceRoomLayout />
          </div>
        </div>
        <div className="dk-b t-n">
          <span className="sq">
            <svg className="em" viewBox="0 0 40 40" aria-hidden="true">
              <use href="/artwork.svg#g9522fd6939" />
            </svg>
          </span>
          <span className="t">로비, 4명 통화 중</span>
          <span className="end num">오후 9:04</span>
        </div>
      </div>
      <aside className="rev-caption" aria-label="발화 자막">
        <span className="av a32">
          <i style={{ "--h": "var(--hue-3)" } as CSSProperties}>
            <svg viewBox="0 0 40 40" aria-hidden="true">
              <use href="/artwork.svg#g34ac75384b" />
            </svg>
          </i>
        </span>
        <div>
          <b>Alex</b>
          <p>내가 왼쪽으로 돌게, 바위에서 엄호해 줘</p>
          <small lang="en">I'll flank left, cover me from the rock</small>
        </div>
      </aside>
      <Agent />
    </>
  );
}
