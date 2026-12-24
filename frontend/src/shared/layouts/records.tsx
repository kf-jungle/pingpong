import type { CSSProperties } from "react";
export function RecordsQuickSlot() {
  return (
    <>
      <div className="quick-slot quick-guest" data-user="me">
        <button
          type="button"
          className="sy-person"
          data-person="me"
          data-go="status-menu"
          data-status="듣는 중"
          aria-description="도윤 · 한국어 · 배틀그라운드 게임 중"
        >
          <span className="av a40">
            <i style={{ "--h": "var(--hue-0)" } as CSSProperties}>
              <svg viewBox="0 0 40 40" aria-hidden="true">
                <use href="/artwork.svg#g41c20931cc" />
              </svg>
            </i>
          </span>
          <span>
            <b>
              도윤<small>나</small>
            </b>
            <span className="sy-sub">
              <span>KO</span>듣는 중
            </span>
          </span>
          <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
            <use href="/artwork.svg#g6a881dcd08" />
          </svg>
        </button>
        <button
          type="button"
          className="quick-more"
          aria-label="도윤 더 보기"
          data-quick=""
          aria-haspopup="menu"
          aria-expanded="false"
        >
          <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
            <use href="/artwork.svg#g8778fd626b" />
          </svg>
        </button>
      </div>
    </>
  );
}
export function RecordsPpStack() {
  return (
    <>
      <div className="pp-stack">
        <b>참여자 동의 · 2/2</b>
        <div className="pp-row">
          <span className="av a32">
            <i style={{ "--h": "var(--hue-3)" } as CSSProperties}>
              <svg viewBox="0 0 40 40" aria-hidden="true">
                <use href="/artwork.svg#g34ac75384b" />
              </svg>
            </i>
          </span>
          <b>Alex</b>
          <small>동의함</small>
          <button type="button" className="btn qui" data-pp="withdraw:alex">
            동의 철회
          </button>
        </div>
        <div className="pp-row">
          <span className="av a32">
            <i style={{ "--h": "var(--hue-0)" } as CSSProperties}>
              <svg viewBox="0 0 40 40" aria-hidden="true">
                <use href="/artwork.svg#g41c20931cc" />
              </svg>
            </i>
          </span>
          <b>도윤 (나)</b>
          <small>동의함</small>
          <button type="button" className="btn qui" data-pp="withdraw:me">
            동의 철회
          </button>
        </div>
        <p className="pp-note">
          시연용 · 각 참여자의 응답을 선택해 동의 과정을 확인할 수 있어요.
        </p>
      </div>
    </>
  );
}
