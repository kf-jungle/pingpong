import type { CSSProperties } from "react";
import { MiniBar } from "../call/Controls";
import { Composer } from "../chat/Conversation";
import { ModerationMb, ModerationPageHeader } from "../../shared/layouts";
import { ServerSidebar } from "../workspace/ServerSidebar";
export function BulkDeleteScreen() {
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
              <ModerationPageHeader />
              <MiniBar />
              <div className="ban red">
                <b className="num">4개 선택</b>
                <span className="grow">
                  <span lang="zh">林然</span>의 메시지
                </span>
                <button className="btn" type="button">
                  이 사람 글 모두 선택
                </button>
                <button
                  className="btn"
                  type="button"
                  data-return=""
                  data-go="channel-text"
                >
                  취소
                </button>
              </div>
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
                  <ul className="tx-list pick" data-fit="s">
                    <li data-sender="seo" className="" data-post-key="row0">
                      <span className="av a36">
                        <i style={{ "--h": "var(--hue-2)" } as CSSProperties}>
                          <svg viewBox="0 0 40 40" aria-hidden="true">
                            <use href="/artwork.svg#g2738321280" />
                          </svg>
                        </i>
                      </span>
                      <div className="mb">
                        <div className="hd1">
                          <span className="who">
                            <b>서아</b>
                            <span className="lang" data-l="KO">
                              KO
                            </span>
                          </span>
                          <time>20:41</time>
                        </div>
                        <p>오늘 9시에 로비에서 모여요</p>
                        <div className="rx">
                          <button
                            type="button"
                            className="on"
                            aria-pressed="true"
                          >
                            {"👍 "}
                            <span className="num">4</span>
                          </button>
                          <button
                            type="button"
                            className=""
                            aria-pressed="false"
                          >
                            {"🔥 "}
                            <span className="num">2</span>
                          </button>
                        </div>
                        <div className="pa-post-state" />
                      </div>
                      <span className="pk1">
                        <span className="ck">
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
                            <use href="/artwork.svg#g614b95e7d4" />
                          </svg>
                        </span>
                      </span>
                      <div className="pa-msg-strip">
                        <button
                          className="sy-icon"
                          type="button"
                          data-react=""
                          aria-label="반응 남기기"
                        >
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
                            <use href="/artwork.svg#g567a650be7" />
                          </svg>
                        </button>
                        <button
                          className="sy-icon"
                          type="button"
                          data-msg-action="reply"
                          aria-label="답장"
                        >
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
                            <use href="/artwork.svg#gd425323bb8" />
                          </svg>
                        </button>
                      </div>
                      <button
                        type="button"
                        className="quick-more"
                        aria-label="메시지 더 보기"
                        data-quick=""
                        aria-haspopup="menu"
                        aria-expanded="false"
                      >
                        <svg
                          className="ic"
                          viewBox="0 0 24 24"
                          aria-hidden="true"
                        >
                          <use href="/artwork.svg#g8778fd626b" />
                        </svg>
                      </button>
                    </li>
                    <li
                      data-sender="mia"
                      className="rev-message"
                      data-post-key="row1"
                    >
                      <span className="av a36">
                        <i style={{ "--h": "var(--hue-5)" } as CSSProperties}>
                          <svg viewBox="0 0 40 40" aria-hidden="true">
                            <use href="/artwork.svg#g6df2d0b1a3" />
                          </svg>
                        </i>
                      </span>
                      <div className="mb">
                        <div className="hd1">
                          <span className="who">
                            <b>Mia</b>
                            <span className="lang" data-l="EN">
                              EN
                            </span>
                          </span>
                          <time>20:43</time>
                          <button
                            type="button"
                            className="rev-original"
                            aria-pressed="false"
                            aria-label="원문 보기"
                            title="원문 보기"
                          >
                            <svg
                              className="ic"
                              viewBox="0 0 24 24"
                              aria-hidden="true"
                            >
                              <use href="/artwork.svg#gaf9882b168" />
                            </svg>
                            <span>원문</span>
                          </button>
                        </div>
                        <p className="rev-main">저는 30분쯤 늦을 것 같아요</p>
                        <span className="ox rev-source" lang="en">
                          I might be 30 minutes late
                        </span>
                        <div className="pa-post-state" />
                      </div>
                      <span className="pk1">
                        <span className="ck">
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
                            <use href="/artwork.svg#g614b95e7d4" />
                          </svg>
                        </span>
                      </span>
                      <div className="pa-msg-strip">
                        <button
                          className="sy-icon"
                          type="button"
                          data-react=""
                          aria-label="반응 남기기"
                        >
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
                            <use href="/artwork.svg#g567a650be7" />
                          </svg>
                        </button>
                        <button
                          className="sy-icon"
                          type="button"
                          data-msg-action="reply"
                          aria-label="답장"
                        >
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
                            <use href="/artwork.svg#gd425323bb8" />
                          </svg>
                        </button>
                      </div>
                      <button
                        type="button"
                        className="quick-more"
                        aria-label="메시지 더 보기"
                        data-quick=""
                        aria-haspopup="menu"
                        aria-expanded="false"
                      >
                        <svg
                          className="ic"
                          viewBox="0 0 24 24"
                          aria-hidden="true"
                        >
                          <use href="/artwork.svg#g8778fd626b" />
                        </svg>
                      </button>
                    </li>
                    <li
                      data-sender="haru"
                      className="rev-message"
                      data-post-key="row2"
                    >
                      <span className="av a36">
                        <i style={{ "--h": "var(--hue-1)" } as CSSProperties}>
                          <svg viewBox="0 0 40 40" aria-hidden="true">
                            <use href="/artwork.svg#g843f3160f8" />
                          </svg>
                        </i>
                      </span>
                      <ModerationMb />
                      <span className="pk1">
                        <span className="ck">
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
                            <use href="/artwork.svg#g614b95e7d4" />
                          </svg>
                        </span>
                      </span>
                      <div className="pa-msg-strip">
                        <button
                          className="sy-icon"
                          type="button"
                          data-react=""
                          aria-label="반응 남기기"
                        >
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
                            <use href="/artwork.svg#g567a650be7" />
                          </svg>
                        </button>
                        <button
                          className="sy-icon"
                          type="button"
                          data-msg-action="reply"
                          aria-label="답장"
                        >
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
                            <use href="/artwork.svg#gd425323bb8" />
                          </svg>
                        </button>
                      </div>
                      <button
                        type="button"
                        className="quick-more"
                        aria-label="메시지 더 보기"
                        data-quick=""
                        aria-haspopup="menu"
                        aria-expanded="false"
                      >
                        <svg
                          className="ic"
                          viewBox="0 0 24 24"
                          aria-hidden="true"
                        >
                          <use href="/artwork.svg#g8778fd626b" />
                        </svg>
                      </button>
                    </li>
                    <li
                      data-sender="yu"
                      className="rev-message"
                      data-post-key="row3"
                    >
                      <span className="av a36">
                        <i style={{ "--h": "var(--hue-4)" } as CSSProperties}>
                          <svg viewBox="0 0 40 40" aria-hidden="true">
                            <use href="/artwork.svg#ge2fe449171" />
                          </svg>
                        </i>
                      </span>
                      <div className="mb">
                        <div className="hd1">
                          <span className="who">
                            <b>
                              <span lang="zh">小雨</span>
                            </b>
                            <span className="lang" data-l="ZH">
                              ZH
                            </span>
                          </span>
                          <time>20:46</time>
                          <button
                            type="button"
                            className="rev-original"
                            aria-pressed="false"
                            aria-label="원문 보기"
                            title="원문 보기"
                          >
                            <svg
                              className="ic"
                              viewBox="0 0 24 24"
                              aria-hidden="true"
                            >
                              <use href="/artwork.svg#gaf9882b168" />
                            </svg>
                            <span>원문</span>
                          </button>
                        </div>
                        <p className="rev-main">지난번 그 맵 또 하나요?</p>
                        <span className="ox rev-source" lang="zh">
                          还打上次那张图吗？
                        </span>
                        <div className="pa-post-state" />
                      </div>
                      <span className="pk1">
                        <span className="ck">
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
                            <use href="/artwork.svg#g614b95e7d4" />
                          </svg>
                        </span>
                      </span>
                      <div className="pa-msg-strip">
                        <button
                          className="sy-icon"
                          type="button"
                          data-react=""
                          aria-label="반응 남기기"
                        >
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
                            <use href="/artwork.svg#g567a650be7" />
                          </svg>
                        </button>
                        <button
                          className="sy-icon"
                          type="button"
                          data-msg-action="reply"
                          aria-label="답장"
                        >
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
                            <use href="/artwork.svg#gd425323bb8" />
                          </svg>
                        </button>
                      </div>
                      <button
                        type="button"
                        className="quick-more"
                        aria-label="메시지 더 보기"
                        data-quick=""
                        aria-haspopup="menu"
                        aria-expanded="false"
                      >
                        <svg
                          className="ic"
                          viewBox="0 0 24 24"
                          aria-hidden="true"
                        >
                          <use href="/artwork.svg#g8778fd626b" />
                        </svg>
                      </button>
                    </li>
                    <li data-sender="seo" className="" data-post-key="row4">
                      <span className="av a36">
                        <i style={{ "--h": "var(--hue-2)" } as CSSProperties}>
                          <svg viewBox="0 0 40 40" aria-hidden="true">
                            <use href="/artwork.svg#g2738321280" />
                          </svg>
                        </i>
                      </span>
                      <div className="mb">
                        <div className="hd1">
                          <span className="who">
                            <b>서아</b>
                            <span className="lang" data-l="KO">
                              KO
                            </span>
                          </span>
                          <time>20:52</time>
                        </div>
                        <p>오늘 모집 마감했어요</p>
                        <div className="pa-post-state" />
                      </div>
                      <span className="pk1">
                        <span className="ck">
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
                            <use href="/artwork.svg#g614b95e7d4" />
                          </svg>
                        </span>
                      </span>
                      <div className="pa-msg-strip">
                        <button
                          className="sy-icon"
                          type="button"
                          data-react=""
                          aria-label="반응 남기기"
                        >
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
                            <use href="/artwork.svg#g567a650be7" />
                          </svg>
                        </button>
                        <button
                          className="sy-icon"
                          type="button"
                          data-msg-action="reply"
                          aria-label="답장"
                        >
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
                            <use href="/artwork.svg#gd425323bb8" />
                          </svg>
                        </button>
                      </div>
                      <button
                        type="button"
                        className="quick-more"
                        aria-label="메시지 더 보기"
                        data-quick=""
                        aria-haspopup="menu"
                        aria-expanded="false"
                      >
                        <svg
                          className="ic"
                          viewBox="0 0 24 24"
                          aria-hidden="true"
                        >
                          <use href="/artwork.svg#g8778fd626b" />
                        </svg>
                      </button>
                    </li>
                    <li data-sender="lin" className="sel" data-post-key="row5">
                      <span className="av a36">
                        <i style={{ "--h": "var(--hue-0)" } as CSSProperties}>
                          <svg viewBox="0 0 40 40" aria-hidden="true">
                            <use href="/artwork.svg#g98c963fe9c" />
                          </svg>
                        </i>
                      </span>
                      <div className="mb">
                        <div className="hd1">
                          <span className="who">
                            <b>
                              <span lang="zh">林然</span>
                            </b>
                            <span className="lang" data-l="ZH">
                              ZH
                            </span>
                          </span>
                          <time>20:55</time>
                        </div>
                        <p>무료 스킨 받기 skin.example/a</p>
                        <div className="pa-post-state" />
                      </div>
                      <span className="pk1">
                        <span className="ck on">
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
                            <use href="/artwork.svg#g614b95e7d4" />
                          </svg>
                        </span>
                      </span>
                      <div className="pa-msg-strip">
                        <button
                          className="sy-icon"
                          type="button"
                          data-react=""
                          aria-label="반응 남기기"
                        >
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
                            <use href="/artwork.svg#g567a650be7" />
                          </svg>
                        </button>
                        <button
                          className="sy-icon"
                          type="button"
                          data-msg-action="reply"
                          aria-label="답장"
                        >
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
                            <use href="/artwork.svg#gd425323bb8" />
                          </svg>
                        </button>
                      </div>
                      <button
                        type="button"
                        className="quick-more"
                        aria-label="메시지 더 보기"
                        data-quick=""
                        aria-haspopup="menu"
                        aria-expanded="false"
                      >
                        <svg
                          className="ic"
                          viewBox="0 0 24 24"
                          aria-hidden="true"
                        >
                          <use href="/artwork.svg#g8778fd626b" />
                        </svg>
                      </button>
                    </li>
                    <li
                      data-sender="lin"
                      className="sel cont"
                      data-post-key="row6"
                    >
                      <span className="av a36">
                        <i style={{ "--h": "var(--hue-0)" } as CSSProperties}>
                          <svg viewBox="0 0 40 40" aria-hidden="true">
                            <use href="/artwork.svg#g98c963fe9c" />
                          </svg>
                        </i>
                      </span>
                      <div className="mb">
                        <div className="hd1">
                          <span className="who">
                            <b>
                              <span lang="zh">林然</span>
                            </b>
                            <span className="lang" data-l="ZH">
                              ZH
                            </span>
                          </span>
                          <time>20:55</time>
                        </div>
                        <p>무료 스킨 받기 skin.example/b</p>
                        <div className="pa-post-state" />
                      </div>
                      <span className="pk1">
                        <span className="ck on">
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
                            <use href="/artwork.svg#g614b95e7d4" />
                          </svg>
                        </span>
                      </span>
                      <div className="pa-msg-strip">
                        <button
                          className="sy-icon"
                          type="button"
                          data-react=""
                          aria-label="반응 남기기"
                        >
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
                            <use href="/artwork.svg#g567a650be7" />
                          </svg>
                        </button>
                        <button
                          className="sy-icon"
                          type="button"
                          data-msg-action="reply"
                          aria-label="답장"
                        >
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
                            <use href="/artwork.svg#gd425323bb8" />
                          </svg>
                        </button>
                      </div>
                      <button
                        type="button"
                        className="quick-more"
                        aria-label="메시지 더 보기"
                        data-quick=""
                        aria-haspopup="menu"
                        aria-expanded="false"
                      >
                        <svg
                          className="ic"
                          viewBox="0 0 24 24"
                          aria-hidden="true"
                        >
                          <use href="/artwork.svg#g8778fd626b" />
                        </svg>
                      </button>
                    </li>
                    <li
                      data-sender="lin"
                      className="sel cont"
                      data-post-key="row7"
                    >
                      <span className="av a36">
                        <i style={{ "--h": "var(--hue-0)" } as CSSProperties}>
                          <svg viewBox="0 0 40 40" aria-hidden="true">
                            <use href="/artwork.svg#g98c963fe9c" />
                          </svg>
                        </i>
                      </span>
                      <div className="mb">
                        <div className="hd1">
                          <span className="who">
                            <b>
                              <span lang="zh">林然</span>
                            </b>
                            <span className="lang" data-l="ZH">
                              ZH
                            </span>
                          </span>
                          <time>20:55</time>
                        </div>
                        <p>무료 스킨 받기 skin.example/c</p>
                        <div className="pa-post-state" />
                      </div>
                      <span className="pk1">
                        <span className="ck on">
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
                            <use href="/artwork.svg#g614b95e7d4" />
                          </svg>
                        </span>
                      </span>
                      <div className="pa-msg-strip">
                        <button
                          className="sy-icon"
                          type="button"
                          data-react=""
                          aria-label="반응 남기기"
                        >
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
                            <use href="/artwork.svg#g567a650be7" />
                          </svg>
                        </button>
                        <button
                          className="sy-icon"
                          type="button"
                          data-msg-action="reply"
                          aria-label="답장"
                        >
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
                            <use href="/artwork.svg#gd425323bb8" />
                          </svg>
                        </button>
                      </div>
                      <button
                        type="button"
                        className="quick-more"
                        aria-label="메시지 더 보기"
                        data-quick=""
                        aria-haspopup="menu"
                        aria-expanded="false"
                      >
                        <svg
                          className="ic"
                          viewBox="0 0 24 24"
                          aria-hidden="true"
                        >
                          <use href="/artwork.svg#g8778fd626b" />
                        </svg>
                      </button>
                    </li>
                    <li
                      data-sender="lin"
                      className="sel cont"
                      data-post-key="row8"
                    >
                      <span className="av a36">
                        <i style={{ "--h": "var(--hue-0)" } as CSSProperties}>
                          <svg viewBox="0 0 40 40" aria-hidden="true">
                            <use href="/artwork.svg#g98c963fe9c" />
                          </svg>
                        </i>
                      </span>
                      <div className="mb">
                        <div className="hd1">
                          <span className="who">
                            <b>
                              <span lang="zh">林然</span>
                            </b>
                            <span className="lang" data-l="ZH">
                              ZH
                            </span>
                          </span>
                          <time>20:56</time>
                        </div>
                        <p>무료 스킨 받기 skin.example/d</p>
                        <div className="pa-post-state" />
                      </div>
                      <span className="pk1">
                        <span className="ck on">
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
                            <use href="/artwork.svg#g614b95e7d4" />
                          </svg>
                        </span>
                      </span>
                      <div className="pa-msg-strip">
                        <button
                          className="sy-icon"
                          type="button"
                          data-react=""
                          aria-label="반응 남기기"
                        >
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
                            <use href="/artwork.svg#g567a650be7" />
                          </svg>
                        </button>
                        <button
                          className="sy-icon"
                          type="button"
                          data-msg-action="reply"
                          aria-label="답장"
                        >
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
                            <use href="/artwork.svg#gd425323bb8" />
                          </svg>
                        </button>
                      </div>
                      <button
                        type="button"
                        className="quick-more"
                        aria-label="메시지 더 보기"
                        data-quick=""
                        aria-haspopup="menu"
                        aria-expanded="false"
                      >
                        <svg
                          className="ic"
                          viewBox="0 0 24 24"
                          aria-hidden="true"
                        >
                          <use href="/artwork.svg#g8778fd626b" />
                        </svg>
                      </button>
                    </li>
                    <li
                      data-sender="ken"
                      className="rev-message"
                      data-post-key="row9"
                    >
                      <span className="av a36">
                        <i style={{ "--h": "var(--hue-2)" } as CSSProperties}>
                          <svg viewBox="0 0 40 40" aria-hidden="true">
                            <use href="/artwork.svg#g1d0dc15627" />
                          </svg>
                        </i>
                      </span>
                      <div className="mb">
                        <div className="hd1">
                          <span className="who">
                            <b>Kenji</b>
                            <span className="lang" data-l="JA">
                              JA
                            </span>
                          </span>
                          <time>20:57</time>
                          <button
                            type="button"
                            className="rev-original"
                            aria-pressed="false"
                            aria-label="원문 보기"
                            title="원문 보기"
                          >
                            <svg
                              className="ic"
                              viewBox="0 0 24 24"
                              aria-hidden="true"
                            >
                              <use href="/artwork.svg#gaf9882b168" />
                            </svg>
                            <span>원문</span>
                          </button>
                        </div>
                        <p className="rev-main">이거 스팸 아니야?</p>
                        <span className="ox rev-source" lang="ja">
                          これスパムじゃない？
                        </span>
                        <div className="pa-post-state" />
                      </div>
                      <span className="pk1">
                        <span className="ck">
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
                            <use href="/artwork.svg#g614b95e7d4" />
                          </svg>
                        </span>
                      </span>
                      <div className="pa-msg-strip">
                        <button
                          className="sy-icon"
                          type="button"
                          data-react=""
                          aria-label="반응 남기기"
                        >
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
                            <use href="/artwork.svg#g567a650be7" />
                          </svg>
                        </button>
                        <button
                          className="sy-icon"
                          type="button"
                          data-msg-action="reply"
                          aria-label="답장"
                        >
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
                            <use href="/artwork.svg#gd425323bb8" />
                          </svg>
                        </button>
                      </div>
                      <button
                        type="button"
                        className="quick-more"
                        aria-label="메시지 더 보기"
                        data-quick=""
                        aria-haspopup="menu"
                        aria-expanded="false"
                      >
                        <svg
                          className="ic"
                          viewBox="0 0 24 24"
                          aria-hidden="true"
                        >
                          <use href="/artwork.svg#g8778fd626b" />
                        </svg>
                      </button>
                    </li>
                  </ul>
                  <Composer kind="text" />
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>
      <div className="scrim dv-mid">
        <section
          className="dlg t-r"
          role="dialog"
          aria-label="메시지 4개를 지울까요?"
        >
          <header className="dlg-h">
            <div className="grow">
              <h2>메시지 4개를 지울까요?</h2>
              <p className="mut">
                {"일반, "}
                <span lang="zh">林然</span>, 20:55부터 20:56까지
              </p>
            </div>
            <button
              className="ib"
              type="button"
              aria-label="닫기"
              data-return=""
              data-go="channel-text"
            >
              <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                <use href="/artwork.svg#ga233ce88ca" />
              </svg>
            </button>
          </header>
          <div className="dlg-b">
            <p>원문과 번역문이 모두에게서 사라집니다. 되돌릴 수 없습니다.</p>
            <button
              className="row"
              type="button"
              role="checkbox"
              aria-checked="true"
            >
              <span className="ck on">
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#g614b95e7d4" />
                </svg>
              </span>
              스팸으로 신고 목록에 남기기
            </button>
          </div>
          <footer className="dlg-f">
            <button
              className="btn qui"
              type="button"
              data-return=""
              data-go="channel-text"
            >
              취소
            </button>
            <button className="btn dan" type="button">
              <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                <use href="/artwork.svg#gf9001af100" />
              </svg>
              4개 삭제
            </button>
          </footer>
        </section>
      </div>
    </>
  );
}
