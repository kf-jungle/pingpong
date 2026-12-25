import type { CSSProperties } from "react";
export function OverlayScreen() {
  return (
    <>
      <div
        className="gd"
        style={{
          gridTemplateColumns: "minmax(0px, 1fr)",
          gridTemplateRows: "minmax(0px, 1fr)",
          gridTemplateAreas: '"g"',
        }}
      >
        <section
          className="rg t-m"
          data-k="gm.scene"
          data-r="게임 화면"
          style={{
            gridRowStart: "g",
            gridColumnStart: "g",
            gridRowEnd: "g",
            gridColumnEnd: "g",
          }}
        >
          <div className="in">
            <div className="gm">
              <svg
                className="art-s"
                viewBox="0 0 1440 900"
                preserveAspectRatio="xMidYMid slice"
                aria-hidden="true"
              >
                <use href="/artwork.svg#g0a2a9a295a" />
              </svg>
            </div>
          </div>
        </section>
        <section
          className="rg t-n fl"
          data-k="in.keys"
          data-r="정보"
          style={{
            left: "1112px",
            top: "24px",
            width: "304px",
            height: "48px",
          }}
        >
          <div className="in">
            <div className="in-keys">
              <span>
                <span className="kbd">F8</span>마이크
              </span>
              <span>
                <span className="kbd">F9</span>통역
              </span>
              <span>
                <span className="kbd">F10</span>듣기
              </span>
              <span className="num">0.9초</span>
            </div>
          </div>
        </section>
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
    </>
  );
}
