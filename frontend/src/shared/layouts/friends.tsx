import { people, useDemo } from "../../app/store";
import { Avatar } from "../Avatar";
import type { CSSProperties } from "react";
import { AudioMode, CallCorner, MiniBar } from "../../features/call/Controls";
import { ChatServerMenu } from "./chat";
import { MediaDiv, MediaDiv2, MediaPageHeader } from "./media";
import { RecordsQuickSlot } from "./records";
export function FriendsRegion() {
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
          <div className="pg">
            <MediaPageHeader />
            <MiniBar />
            <div className="pg-s">
              <div className="pad col frs">
                <div className="inp">
                  <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                    <use href="/artwork.svg#g9209ec9a2a" />
                  </svg>
                  <span className="grow t ph">이름이나 번호로 찾기</span>
                </div>
                <div>
                  <p className="cat">지금 함께 통화 중 3</p>
                  <ul className="ls">
                    <li className="li">
                      <span className="av a40">
                        <i style={{ "--h": "var(--hue-3)" } as CSSProperties}>
                          <svg viewBox="0 0 40 40" aria-hidden="true">
                            <use href="/artwork.svg#g34ac75384b" />
                          </svg>
                        </i>
                        <span className="st game" />
                      </span>
                      <div className="grow">
                        <p className="t str">
                          {"Alex "}
                          <span className="mut num">#0317</span>
                        </p>
                        <p className="t sm mut">배틀그라운드 게임 중</p>
                      </div>
                      <span className="lang" data-l="EN">
                        EN
                      </span>
                      <button
                        className="ib"
                        type="button"
                        aria-label="Alex 통화 보기"
                        data-peer="alex"
                        data-go="dm-call"
                      >
                        <svg
                          className="ic"
                          viewBox="0 0 24 24"
                          aria-hidden="true"
                        >
                          <use href="/artwork.svg#ga5f1e0326e" />
                        </svg>
                      </button>
                      <button
                        className="ib"
                        type="button"
                        aria-label="Alex에게 메시지 보내기"
                        data-peer="alex"
                        data-go="dm"
                      >
                        <svg
                          className="ic"
                          viewBox="0 0 24 24"
                          aria-hidden="true"
                        >
                          <use href="/artwork.svg#gfc1cb0db77" />
                        </svg>
                      </button>
                      <button
                        className="ib"
                        type="button"
                        aria-label="Alex 더 보기"
                        data-quick=""
                        data-user="alex"
                        data-friend=""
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
                    <li className="li">
                      <span className="av a40">
                        <i style={{ "--h": "var(--hue-1)" } as CSSProperties}>
                          <svg viewBox="0 0 40 40" aria-hidden="true">
                            <use href="/artwork.svg#g843f3160f8" />
                          </svg>
                        </i>
                      </span>
                      <div className="grow">
                        <p className="t str">
                          {"Haruto "}
                          <span className="mut num">#7755</span>
                        </p>
                        <p className="t sm mut">로비</p>
                      </div>
                      <span className="lang" data-l="JA">
                        JA
                      </span>
                      <button
                        className="ib"
                        type="button"
                        aria-label="Haruto 통화 보기"
                        data-peer="haru"
                        data-go="dm-call"
                      >
                        <svg
                          className="ic"
                          viewBox="0 0 24 24"
                          aria-hidden="true"
                        >
                          <use href="/artwork.svg#ga5f1e0326e" />
                        </svg>
                      </button>
                      <button
                        className="ib"
                        type="button"
                        aria-label="Haruto에게 메시지 보내기"
                        data-peer="haru"
                        data-go="dm"
                      >
                        <svg
                          className="ic"
                          viewBox="0 0 24 24"
                          aria-hidden="true"
                        >
                          <use href="/artwork.svg#gfc1cb0db77" />
                        </svg>
                      </button>
                      <button
                        className="ib"
                        type="button"
                        aria-label="Haruto 더 보기"
                        data-quick=""
                        data-user="haru"
                        data-friend=""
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
                    <li className="li">
                      <span className="av a40">
                        <i style={{ "--h": "var(--hue-4)" } as CSSProperties}>
                          <svg viewBox="0 0 40 40" aria-hidden="true">
                            <use href="/artwork.svg#ge2fe449171" />
                          </svg>
                        </i>
                        <span className="st game" />
                      </span>
                      <div className="grow">
                        <p className="t str">
                          <span lang="zh">小雨</span>{" "}
                          <span className="mut num">#2290</span>
                        </p>
                        <p className="t sm mut">배틀그라운드 게임 중</p>
                      </div>
                      <span className="lang" data-l="ZH">
                        ZH
                      </span>
                      <button
                        className="ib"
                        type="button"
                        aria-label="小雨 통화 보기"
                        data-peer="yu"
                        data-go="dm-call"
                      >
                        <svg
                          className="ic"
                          viewBox="0 0 24 24"
                          aria-hidden="true"
                        >
                          <use href="/artwork.svg#ga5f1e0326e" />
                        </svg>
                      </button>
                      <button
                        className="ib"
                        type="button"
                        aria-label="小雨에게 메시지 보내기"
                        data-peer="yu"
                        data-go="dm"
                      >
                        <svg
                          className="ic"
                          viewBox="0 0 24 24"
                          aria-hidden="true"
                        >
                          <use href="/artwork.svg#gfc1cb0db77" />
                        </svg>
                      </button>
                      <button
                        className="ib"
                        type="button"
                        aria-label="小雨 더 보기"
                        data-quick=""
                        data-user="yu"
                        data-friend=""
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
                </div>
                <MediaDiv />
                <MediaDiv2 />
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
export function FriendsRegion2() {
  return (
    <>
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
          <aside className="sy-side">
            <div className="sy-server">
              <button
                type="button"
                data-ui="servers"
                aria-expanded="false"
                aria-label="서버 전환, 홈"
              >
                <img className="sy-mark" src="/pingpong.svg" alt="PingPong" />
                <b className="t">홈</b>
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#ge28539fde2" />
                </svg>
              </button>
              <button
                type="button"
                className="sy-icon"
                data-ui="fold"
                aria-label="사이드바 접기"
                title="사이드바 접기"
              >
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#g6d1ee012bc" />
                </svg>
              </button>
            </div>
            <ChatServerMenu />
            <nav className="sy-tree" aria-label="홈">
              <button type="button" className="sy-item" data-go="search">
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#g9209ec9a2a" />
                </svg>
                대화 찾기
              </button>
              <button type="button" className="sy-item" data-go="home">
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#ge5c7a0ac8a" />
                </svg>
                파티 찾기
              </button>
              <button type="button" className="sy-item" data-go="friends">
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#ga96d0c3a68" />
                </svg>
                친구
              </button>
              <button type="button" className="sy-item" data-go="explore">
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#g39194eed8c" />
                </svg>
                게임별 서버
              </button>
              <button type="button" className="sy-item" data-go="server-create">
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#gf1600a2ef8" />
                </svg>
                서버 만들기
              </button>
              <h3>개인 대화</h3>
              <button
                type="button"
                className="ch1 dmr"
                data-peer="alex"
                data-go="dm"
              >
                <span className="av a32">
                  <i style={{ "--h": "var(--hue-3)" } as CSSProperties}>
                    <svg viewBox="0 0 40 40" aria-hidden="true">
                      <use href="/artwork.svg#g34ac75384b" />
                    </svg>
                  </i>
                  <span className="st game" />
                </span>
                <span className="nm">
                  <span className="t">Alex</span>
                  <span className="mut t">게임 중</span>
                </span>
              </button>
              <button type="button" className="ch1 dmr" data-go="dm-group">
                <span className="av a32 grp">
                  <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                    <use href="/artwork.svg#ga96d0c3a68" />
                  </svg>
                </span>
                <span className="nm">
                  <span className="t">주말 스쿼드</span>
                  <span className="mut t">4명</span>
                </span>
              </button>
              <button
                type="button"
                className="ch1 dmr on"
                data-peer="haru"
                data-go="dm"
              >
                <span className="av a32">
                  <i style={{ "--h": "var(--hue-1)" } as CSSProperties}>
                    <svg viewBox="0 0 40 40" aria-hidden="true">
                      <use href="/artwork.svg#g843f3160f8" />
                    </svg>
                  </i>
                  <span className="st on" />
                </span>
                <span className="nm">
                  <span className="t">Haruto</span>
                  <span className="mut t">로비</span>
                </span>
              </button>
              <button type="button" className="ch1 dmr" data-go="dm-warning">
                <span className="av a32">
                  <i style={{ "--h": "var(--hue-3)" } as CSSProperties}>
                    <svg viewBox="0 0 40 40" aria-hidden="true">
                      <use href="/artwork.svg#ga4db0d41ca" />
                    </svg>
                  </i>
                </span>
                <span className="nm">
                  <span className="t">PUBG_Event_KR</span>
                  <span className="mut t">모르는 사람</span>
                </span>
                <span className="cnt">1</span>
              </button>
            </nav>
            <CallCorner />
          </aside>
        </div>
      </section>
    </>
  );
}
export function FriendsTranscriptPane() {
  const peer = useDemo((s) => s.peer);
  const [name] = people[peer];
  return (
    <>
      <div className="rev-conversation">
        <section className="sy-script">
          <header>
            <h2>실시간 통역</h2>
            <AudioMode />
          </header>
          <ol className="sy-log" aria-label="실시간 통역 스크립트">
            <li
              className="sy-line rev-message"
              data-sender={peer}
              data-time="21:40:02"
            >
              <button
                className="rev-face"
                type="button"
                aria-label={name + " 설정"}
                data-person={peer}
                data-go="call-member"
              >
                <Avatar id={peer} size={40} />
              </button>
              <div className="sy-words">
                <div className="rev-by">
                  <b>{name}</b>
                  <time>21:40</time>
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
                <span className="rev-main">어제 대회 봤어?</span>
                <span className="ox rev-source" lang="ja">
                  昨日の大会見た？
                </span>
                <span className="pa-sent" role="status" />
              </div>
              <button className="rev-fix" type="button" data-flag="21:40:02">
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#g4efcf3a38c" />
                </svg>
                이상해요
              </button>
              <button
                type="button"
                className="quick-more"
                aria-label="메시지 더 보기"
                data-quick=""
                aria-haspopup="menu"
                aria-expanded="false"
              >
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#g8778fd626b" />
                </svg>
              </button>
            </li>
            <li
              className="sy-line rev-message"
              data-sender="me"
              data-time="21:40:09"
            >
              <button
                className="rev-face"
                type="button"
                aria-label="도윤 설정"
                data-go="status-menu"
              >
                <span className="av a40">
                  <i style={{ "--h": "var(--hue-0)" } as CSSProperties}>
                    <svg viewBox="0 0 40 40" aria-hidden="true">
                      <use href="/artwork.svg#g41c20931cc" />
                    </svg>
                  </i>
                </span>
              </button>
              <div className="sy-words">
                <div className="rev-by">
                  <b>도윤 (나)</b>
                  <time>21:40</time>
                </div>
                <span className="rev-main">봤지, 마지막 판이 대단하더라</span>
                <span className="pa-sent" role="status" />
              </div>
              <button className="rev-fix" type="button" data-meaning="21:40:09">
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#gaf9882b168" />
                </svg>
                전달된 뜻 보기
              </button>
              <button
                type="button"
                className="quick-more"
                aria-label="메시지 더 보기"
                data-quick=""
                aria-haspopup="menu"
                aria-expanded="false"
              >
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#g8778fd626b" />
                </svg>
              </button>
            </li>
            <li
              className="sy-line rev-message"
              data-sender="me"
              data-time="21:40:20"
            >
              <button
                className="rev-face"
                type="button"
                aria-label="도윤 설정"
                data-go="status-menu"
              >
                <span className="av a40">
                  <i style={{ "--h": "var(--hue-0)" } as CSSProperties}>
                    <svg viewBox="0 0 40 40" aria-hidden="true">
                      <use href="/artwork.svg#g41c20931cc" />
                    </svg>
                  </i>
                </span>
              </button>
              <div className="sy-words">
                <div className="rev-by">
                  <b>도윤 (나)</b>
                  <time>21:40</time>
                </div>
                <span className="rev-main">토요일 대회 팀 정했어?</span>
                <span className="pa-sent" role="status" />
              </div>
              <button className="rev-fix" type="button" data-meaning="21:40:20">
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#gaf9882b168" />
                </svg>
                전달된 뜻 보기
              </button>
              <button
                type="button"
                className="quick-more"
                aria-label="메시지 더 보기"
                data-quick=""
                aria-haspopup="menu"
                aria-expanded="false"
              >
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#g8778fd626b" />
                </svg>
              </button>
            </li>
            <li
              className="sy-line rev-message"
              data-sender={peer}
              data-time="21:40:26"
            >
              <button
                className="rev-face"
                type="button"
                aria-label={name + " 설정"}
                data-person={peer}
                data-go="call-member"
              >
                <Avatar id={peer} size={40} />
              </button>
              <div className="sy-words">
                <div className="rev-by">
                  <b>{name}</b>
                  <time>21:40</time>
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
                <span className="rev-main">
                  아직이야. 같이 나갈 사람 한 명 더 찾고 있어
                </span>
                <span className="ox rev-source" lang="ja">
                  まだだよ。一緒に出る人をもう一人探してる
                </span>
                <span className="pa-sent" role="status" />
              </div>
              <button className="rev-fix" type="button" data-flag="21:40:26">
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#g4efcf3a38c" />
                </svg>
                이상해요
              </button>
              <button
                type="button"
                className="quick-more"
                aria-label="메시지 더 보기"
                data-quick=""
                aria-haspopup="menu"
                aria-expanded="false"
              >
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#g8778fd626b" />
                </svg>
              </button>
            </li>
          </ol>
        </section>
      </div>
    </>
  );
}
export function FriendsRegion3() {
  const peer = useDemo((s) => s.peer);
  const [name, lang] = people[peer];
  return (
    <>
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
          <div className="sy-people" role="group" aria-label="통화 참여자">
            <div className="quick-slot quick-guest" data-user={peer}>
              <button
                type="button"
                className="sy-person play"
                data-person={peer}
                data-go="call-member"
                data-gain="1"
                data-playback="translated"
                aria-description={name + " · " + lang + " · 온라인"}
              >
                <Avatar id={peer} size={40} />
                <span>
                  <b>{name}</b>
                  <span className="sy-sub" data-word="번역 재생 중">
                    <span>{lang}</span>번역 재생 중
                  </span>
                </span>
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#gaf9882b168" />
                </svg>
              </button>
              <button
                type="button"
                className="quick-more"
                aria-label={name + " 더 보기"}
                data-quick=""
                aria-haspopup="menu"
                aria-expanded="false"
              >
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#g8778fd626b" />
                </svg>
              </button>
            </div>
            <RecordsQuickSlot />
          </div>
        </div>
      </section>
    </>
  );
}
export function FriendsTools() {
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
