import type { CSSProperties } from "react";
import { PartyAccountTools } from "./party";
export function MediaDiv() {
  return (
    <>
      <div>
        <p className="cat">부를 수 있는 친구 2</p>
        <ul className="ls">
          <li className="li">
            <span className="av a40">
              <i style={{ "--h": "var(--hue-2)" } as CSSProperties}>
                <svg viewBox="0 0 40 40" aria-hidden="true">
                  <use href="/artwork.svg#g2738321280" />
                </svg>
              </i>
            </span>
            <div className="grow">
              <p className="t str">
                {"서아 "}
                <span className="mut num">#1108</span>
              </p>
              <p className="t sm mut">온라인</p>
            </div>
            <span className="lang" data-l="KO">
              KO
            </span>
            <button
              className="ib"
              type="button"
              aria-label="서아 통화로 초대"
              data-go="party-invite"
            >
              <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                <use href="/artwork.svg#geaa34c8adf" />
              </svg>
            </button>
            <button
              className="ib"
              type="button"
              aria-label="서아에게 메시지 보내기"
              data-peer="seo"
              data-go="dm"
            >
              <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                <use href="/artwork.svg#gfc1cb0db77" />
              </svg>
            </button>
            <button
              className="ib"
              type="button"
              aria-label="서아 더 보기"
              data-quick=""
              data-user="seo"
              data-friend=""
            >
              <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                <use href="/artwork.svg#g8778fd626b" />
              </svg>
            </button>
          </li>
          <li className="li">
            <span className="av a40">
              <i style={{ "--h": "var(--hue-5)" } as CSSProperties}>
                <svg viewBox="0 0 40 40" aria-hidden="true">
                  <use href="/artwork.svg#g6df2d0b1a3" />
                </svg>
              </i>
              <span className="st idle" />
            </span>
            <div className="grow">
              <p className="t str">
                {"Mia "}
                <span className="mut num">#5120</span>
              </p>
              <p className="t sm mut">자리 비움 12분째</p>
            </div>
            <span className="lang" data-l="EN">
              EN
            </span>
            <button
              className="ib"
              type="button"
              aria-label="Mia 통화로 초대"
              data-go="party-invite"
            >
              <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                <use href="/artwork.svg#geaa34c8adf" />
              </svg>
            </button>
            <button
              className="ib"
              type="button"
              aria-label="Mia에게 메시지 보내기"
              data-peer="mia"
              data-go="dm"
            >
              <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                <use href="/artwork.svg#gfc1cb0db77" />
              </svg>
            </button>
            <button
              className="ib"
              type="button"
              aria-label="Mia 더 보기"
              data-quick=""
              data-user="mia"
              data-friend=""
            >
              <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                <use href="/artwork.svg#g8778fd626b" />
              </svg>
            </button>
          </li>
        </ul>
      </div>
    </>
  );
}
export function MediaPageHeader() {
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
            <use href="/artwork.svg#ga96d0c3a68" />
          </svg>
          <h1>친구</h1>
        </div>
        <div className="tabs">
          <button
            type="button"
            className="on"
            aria-pressed="true"
            data-go="friends"
          >
            전체
          </button>
          <button
            type="button"
            className=""
            aria-pressed="false"
            data-go="friend-requests"
          >
            받은 요청 2
          </button>
          <button
            type="button"
            className=""
            aria-pressed="false"
            data-go="set-privacy"
          >
            차단한 사람
          </button>
        </div>
        <div className="ph-x">
          <button className="btn pri" type="button" data-go="friend-requests">
            <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
              <use href="/artwork.svg#geaa34c8adf" />
            </svg>
            친구 추가
          </button>
        </div>
        <PartyAccountTools />
      </header>
    </>
  );
}
export function MediaDiv2() {
  return (
    <>
      <div>
        <p className="cat">지금은 부를 수 없는 친구 2</p>
        <ul className="ls">
          <li className="li">
            <span className="av a40">
              <i style={{ "--h": "var(--hue-5)" } as CSSProperties}>
                <svg viewBox="0 0 40 40" aria-hidden="true">
                  <use href="/artwork.svg#g45b96cb08a" />
                </svg>
              </i>
              <span className="st dnd" />
            </span>
            <div className="grow">
              <p className="t str">
                {"민재 "}
                <span className="mut num">#6672</span>
              </p>
              <p className="t sm mut">방해 금지, 랭크 올리는 중</p>
            </div>
            <span className="lang" data-l="KO">
              KO
            </span>
            <button
              className="ib"
              type="button"
              aria-label="민재 메시지 남기기"
              data-peer="min"
              data-go="dm"
            >
              <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                <use href="/artwork.svg#gfc1cb0db77" />
              </svg>
            </button>
            <button
              className="ib"
              type="button"
              aria-label="민재 더 보기"
              data-quick=""
              data-user="min"
              data-friend=""
            >
              <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                <use href="/artwork.svg#g8778fd626b" />
              </svg>
            </button>
          </li>
          <li className="li">
            <span className="av a40">
              <i style={{ "--h": "var(--hue-4)" } as CSSProperties}>
                <svg viewBox="0 0 40 40" aria-hidden="true">
                  <use href="/artwork.svg#g2738321280" />
                </svg>
              </i>
              <span className="st off" />
            </span>
            <div className="grow">
              <p className="t str">
                {"하람 "}
                <span className="mut num">#6104</span>
              </p>
              <p className="t sm mut">3시간 전 접속</p>
            </div>
            <span className="lang" data-l="KO">
              KO
            </span>
            <button
              className="ib"
              type="button"
              aria-label="하람 메시지 남기기"
              data-peer="hr"
              data-go="dm"
            >
              <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                <use href="/artwork.svg#gfc1cb0db77" />
              </svg>
            </button>
            <button
              className="ib"
              type="button"
              aria-label="하람 더 보기"
              data-quick=""
              data-user="hr"
              data-friend=""
            >
              <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                <use href="/artwork.svg#g8778fd626b" />
              </svg>
            </button>
          </li>
        </ul>
      </div>
    </>
  );
}
