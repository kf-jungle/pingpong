import type { CSSProperties } from "react";
import {
  AudioMode,
  CallHeader,
  FoldedControls,
  MiniBar,
  Participants,
} from "../../features/call/Controls";
import { ChatTools, ChatTools2 } from "./chat";
import { Composer } from "../../features/chat/Conversation";
import { FriendsTools } from "./friends";
import {
  PartyBoardHeader,
  ServerServerParty,
  ServerServerParty2,
} from "./server";
import { SettingsMb } from "./settings";
import { Transcript } from "../../features/call/Transcript";
export function CommonContent() {
  return (
    <>
      <div className="pg-b">
        <div className="tx">
          <ul className="tx-list sm" data-fit="s">
            <li data-sender="yu" className="rev-message" data-post-key="row3">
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
                    <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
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
              <ChatTools2 />
            </li>
            <li data-sender="me" className="" data-post-key="row4">
              <span className="av a36">
                <i style={{ "--h": "var(--hue-0)" } as CSSProperties}>
                  <svg viewBox="0 0 40 40" aria-hidden="true">
                    <use href="/artwork.svg#g41c20931cc" />
                  </svg>
                </i>
              </span>
              <div className="mb">
                <div className="hd1">
                  <span className="who">
                    <b>도윤</b>
                    <span className="lang" data-l="KO">
                      KO
                    </span>
                  </span>
                  <time>20:47</time>
                </div>
                <p>아니요, 오늘은 에란겔만요</p>
                <div className="pa-post-state" />
              </div>
              <ChatTools />
            </li>
            <li data-sender="alex" className="rev-message" data-post-key="row5">
              <span className="av a36">
                <i style={{ "--h": "var(--hue-3)" } as CSSProperties}>
                  <svg viewBox="0 0 40 40" aria-hidden="true">
                    <use href="/artwork.svg#g34ac75384b" />
                  </svg>
                </i>
              </span>
              <SettingsMb />
              <ChatTools2 />
            </li>
            <li data-sender="ken" className="rev-message" data-post-key="row6">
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
                  <time>20:52</time>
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
                <p className="rev-main">봤어요, 북쪽 다리는 피하죠</p>
                <span className="ox rev-source" lang="ja">
                  見ました、北の橋は避けよう
                </span>
                <div className="pa-post-state" />
              </div>
              <ChatTools2 />
            </li>
            <li data-sender="seo" className="" data-post-key="row7">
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
                  <time>20:55</time>
                </div>
                <p>용어집에 지명을 넣었어요. 통역이 이제 제대로 읽어요</p>
                <div className="pa-post-state" />
              </div>
              <FriendsTools />
            </li>
            <li data-sender="yu" className="rev-message" data-post-key="row8">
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
                  <time>20:58</time>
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
                <p className="rev-main">좋아요, 곧 들어갈게요</p>
                <span className="ox rev-source" lang="zh">
                  好的，马上来
                </span>
                <div className="pa-post-state" />
              </div>
              <ChatTools2 />
            </li>
            <li data-sender="seo" className="ping" data-post-key="row9">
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
                  <time>20:59</time>
                </div>
                <p>
                  {"로비 열어 뒀어요. "}
                  <span className="at">@도윤</span>
                  {" 먼저 들어와 있어요"}
                </p>
                <div className="rx">
                  <button type="button" className="" aria-pressed="false">
                    {"👌 "}
                    <span className="num">3</span>
                  </button>
                </div>
                <div className="pa-post-state" />
              </div>
              <FriendsTools />
            </li>
          </ul>
          <Composer kind="text" />
        </div>
      </div>
    </>
  );
}
export function GuestBoardMain() {
  return (
    <>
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
            <MiniBar />
            <div className="sy-board-body">
              <h2>
                파티 모집<span>3팀 모집 중</span>
              </h2>
              <p className="change-room-note">
                들어가면 지금 통화(도윤의 파티 2)에서 나갑니다
              </p>
              <div className="server-parties">
                <article className="server-party" data-listing="9">
                  <div className="party-description">
                    <div>
                      <h3>가볍게 듀오</h3>
                      <small>
                        <svg
                          className="ic"
                          viewBox="0 0 24 24"
                          aria-hidden="true"
                        >
                          <use href="/artwork.svg#g333ab5ea7f" />
                        </svg>
                        도윤의 파티 2 · 임시
                      </small>
                    </div>
                    <p>서버 멤버 누구나</p>
                    <div className="pp-post" />
                  </div>
                  <div className="party-members">
                    <span className="av a32">
                      <i style={{ "--h": "var(--hue-0)" } as CSSProperties}>
                        <svg viewBox="0 0 40 40" aria-hidden="true">
                          <use href="/artwork.svg#g41c20931cc" />
                        </svg>
                      </i>
                    </span>
                    <span>1/2</span>
                  </div>
                  <div className="party-options">
                    <button className="btn" type="button" data-go="party-call">
                      <svg
                        className="ic"
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                      >
                        <use href="/artwork.svg#g439b60590d" />
                      </svg>
                      음성 화면 복귀
                    </button>
                    <button
                      className="btn"
                      type="button"
                      data-invite-room="9"
                      data-go="party-invite"
                    >
                      <svg
                        className="ic"
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                      >
                        <use href="/artwork.svg#geaa34c8adf" />
                      </svg>
                      초대
                    </button>
                    <button
                      type="button"
                      className="sy-icon"
                      data-quick=""
                      aria-haspopup="menu"
                      aria-label="가볍게 듀오 더 보기"
                    >
                      <svg
                        className="ic"
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                      >
                        <use href="/artwork.svg#g8778fd626b" />
                      </svg>
                    </button>
                  </div>
                </article>
                <ServerServerParty />
                <ServerServerParty2 />
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
export function VoiceRoomMain() {
  return (
    <>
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
    </>
  );
}
