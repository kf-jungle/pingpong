import { ServerMenu } from "../../features/workspace/ServerMenu";
import { useDemo as useMenuState } from "../../app/store";
import type { CSSProperties } from "react";
import { ChannelPhX } from "./channel";
import {
  ChatFeed,
  ChatTitle,
  Composer,
} from "../../features/chat/Conversation";
import { CommonContent } from "./common";
import { FriendsTools } from "./friends";
import { MiniBar } from "../../features/call/Controls";
import { PartyAccountTools } from "./party";
import { ServerSidebar } from "../../features/workspace/ServerSidebar";
import { SettingsMb } from "./settings";
export function ChatLayout() {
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
              <CommonContent />
            </div>
          </div>
        </section>
      </div>
    </>
  );
}
export function ChatContent() {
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
            <li
              data-sender="alex"
              className="hot rev-message"
              data-post-key="row5"
            >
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
export function ChatChatList() {
  return (
    <>
      <ul className="tx-list sm" data-fit="s">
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
    </>
  );
}
export function ChatServerMenu() {
  return useMenuState((s) => s.menu) ? <ServerMenu /> : null;
}
export function TextChannelLayout() {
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
              <TextChannelHeader />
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
                  <ChatFeed />
                  <Composer kind="text" />
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>
    </>
  );
}
export function ChatPageHeader() {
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
            <use href="/artwork.svg#ge3e0458a8d" />
          </svg>
          <h1 className="t" title="잡담">
            잡담
          </h1>
        </div>
        <ChannelPhX />
        <PartyAccountTools />
      </header>
    </>
  );
}
export function ChatPageHeader2() {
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
            <use href="/artwork.svg#ge3e0458a8d" />
          </svg>
          <h1 className="t" title="일반">
            일반
          </h1>
        </div>
        <ChannelPhX />
        <PartyAccountTools />
      </header>
    </>
  );
}
export function TextChannelHeader() {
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
        <ChatTitle />
        <ChannelPhX />
        <PartyAccountTools />
      </header>
    </>
  );
}
export function ChatTools() {
  return (
    <>
      <div className="tools">
        <button
          className="ib"
          type="button"
          data-msg-action="reply"
          aria-label="답장"
        >
          <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
            <use href="/artwork.svg#gd425323bb8" />
          </svg>
        </button>
        <button
          className="ib"
          type="button"
          aria-label="반응 남기기"
          data-react=""
        >
          <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
            <use href="/artwork.svg#g567a650be7" />
          </svg>
        </button>
        <button
          className="ib"
          type="button"
          aria-label="스레드에서 답하기"
          data-go="thread"
        >
          <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
            <use href="/artwork.svg#g36d084761a" />
          </svg>
        </button>
        <button
          className="ib"
          type="button"
          aria-label="고치기"
          data-msg-action="edit"
        >
          <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
            <use href="/artwork.svg#ga23a934b75" />
          </svg>
        </button>
        <button
          className="ib"
          type="button"
          aria-label="지우기"
          data-msg-action="delete"
        >
          <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
            <use href="/artwork.svg#gf9001af100" />
          </svg>
        </button>
        <button
          className="ib"
          type="button"
          aria-label="더 보기"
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
export function ChatTools2() {
  return (
    <>
      <div className="tools">
        <button
          className="ib"
          type="button"
          data-msg-action="reply"
          aria-label="답장"
        >
          <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
            <use href="/artwork.svg#gd425323bb8" />
          </svg>
        </button>
        <button
          className="ib"
          type="button"
          aria-label="반응 남기기"
          data-react=""
        >
          <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
            <use href="/artwork.svg#g567a650be7" />
          </svg>
        </button>
        <button
          className="ib"
          type="button"
          aria-label="스레드에서 답하기"
          data-go="thread"
        >
          <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
            <use href="/artwork.svg#g36d084761a" />
          </svg>
        </button>
        <button type="button" className="tl" data-translate-post="">
          <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
            <use href="/artwork.svg#gaf9882b168" />
          </svg>
          번역 고치기
        </button>
        <button
          className="ib"
          type="button"
          aria-label="더 보기"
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
export function ChatWr() {
  return (
    <>
      <div className="wr foc">
        <button
          className="ib"
          type="button"
          aria-label="파일 올리기"
          data-go="upload"
        >
          <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
            <use href="/artwork.svg#gf1600a2ef8" />
          </svg>
        </button>
        <span className="ph t">설명 쓰기</span>
        <button className="ib" type="button" aria-label="이모지">
          <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
            <use href="/artwork.svg#g567a650be7" />
          </svg>
        </button>
        <button
          className="ib"
          type="button"
          aria-label="예약 전송"
          data-go="schedule"
        >
          <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
            <use href="/artwork.svg#g333ab5ea7f" />
          </svg>
        </button>
        <button type="button" className="snd rdy">
          <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
            <use href="/artwork.svg#gf929444d3a" />
          </svg>
          <span>보내기</span>
        </button>
      </div>
    </>
  );
}
