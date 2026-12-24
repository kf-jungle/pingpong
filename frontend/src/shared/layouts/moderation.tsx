import type { CSSProperties } from "react";
import { ChannelPhX } from "./channel";
import { PartyAccountTools } from "./party";
export function ModerationPageHeader() {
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
            <use href="/artwork.svg#g9e880b3e49" />
          </svg>
          <h1>일반</h1>
          <span className="mut t">서버 멤버 모두의 대화</span>
        </div>
        <ChannelPhX />
        <PartyAccountTools />
      </header>
    </>
  );
}
export function ModerationMb() {
  return (
    <>
      <div className="mb">
        <span className="rp">
          <span className="av a20">
            <i style={{ "--h": "var(--hue-5)" } as CSSProperties}>
              <svg viewBox="0 0 40 40" aria-hidden="true">
                <use href="/artwork.svg#g6df2d0b1a3" />
              </svg>
            </i>
          </span>
          <b>Mia</b>
          <span className="t">저는 30분쯤 늦을 것 같아요</span>
        </span>
        <div className="hd1">
          <span className="who">
            <b>Haruto</b>
            <span className="lang" data-l="JA">
              JA
            </span>
          </span>
          <time>20:44</time>
          <button
            type="button"
            className="rev-original"
            aria-pressed="false"
            aria-label="원문 보기"
            title="원문 보기"
          >
            <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
              <use href="/artwork.svg#gaf9882b168" />
            </svg>
            <span>원문</span>
          </button>
        </div>
        <p className="rev-main">그럼 먼저 듀오 돌리고 있을게요</p>
        <span className="ox rev-source" lang="ja">
          じゃあ先にデュオ回してるね
        </span>
        <div className="pa-post-state" />
      </div>
    </>
  );
}
