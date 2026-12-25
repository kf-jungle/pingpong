import { ServerMenu } from "../../features/workspace/ServerMenu";
import { useDemo as useMenuState } from "../../app/store";
import { CallCorner, MiniBar } from "../../features/call/Controls";
import { CommonContent } from "./common";
import { Dictionary } from "../../features/glossary/Dictionary";
import { ModerationPageHeader } from "./moderation";
import { PartyAccountTools } from "./party";
import { ServerSidebar } from "../../features/workspace/ServerSidebar";
export function ChannelLayout() {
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
export function ChannelRegion() {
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
          <div className="se se-one">
            <div className="se-m wide">
              <header className="se-h sy-page-head">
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
                <h1>용어집</h1>
                <span className="grow" />
                <span className="esc">
                  <button
                    className="ib"
                    type="button"
                    aria-label="서버 설정 닫기"
                    data-return=""
                    data-go="channel-text"
                  >
                    <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                      <use href="/artwork.svg#ga233ce88ca" />
                    </svg>
                  </button>
                  <span aria-hidden="true">ESC</span>
                </span>
                <PartyAccountTools />
              </header>
              <div className="se-b">
                <Dictionary />
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
export function ChannelRegion2() {
  return (
    <>
      <section
        className="rg t-n vt"
        data-k="st.hub"
        data-r="설정 목록"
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
                aria-label="서버 전환, 배틀그라운드"
              >
                <img className="sy-mark" src="/pingpong.svg" alt="PingPong" />
                <b className="t">배틀그라운드</b>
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
            <ChannelServerMenu />
            <div className="sy-tree sy-settings-nav">
              <div className="se se-side">
                <nav aria-label="설정">
                  <button type="button" className="hsr">
                    <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                      <use href="/artwork.svg#g9209ec9a2a" />
                    </svg>
                    <span>설정 찾기</span>
                  </button>
                  <p className="gh">새벽 배그단</p>
                  <button
                    type="button"
                    className="se-i"
                    data-go="server-options"
                  >
                    <span>서버 설정</span>
                  </button>
                  <button type="button" className="se-i" data-go="members">
                    <span>멤버</span>
                  </button>
                  <button type="button" className="se-i" data-go="roles">
                    <span>역할</span>
                  </button>
                  <button
                    type="button"
                    className="se-i"
                    data-go="server-invites"
                  >
                    <span>초대 링크</span>
                  </button>
                  <button type="button" className="se-i on" data-go="glossary">
                    <span>용어집</span>
                  </button>
                  <p className="gh">안전</p>
                  <button type="button" className="se-i" data-go="automod">
                    <span>자동 관리</span>
                  </button>
                  <button type="button" className="se-i" data-go="review">
                    <span>신고 검토</span>
                  </button>
                  <button type="button" className="se-i" data-go="bans">
                    <span>차단 목록</span>
                  </button>
                  <button type="button" className="se-i" data-go="audit">
                    <span>감사 로그</span>
                  </button>
                </nav>
              </div>
            </div>
            <CallCorner />
          </aside>
        </div>
      </section>
    </>
  );
}
export function ChannelServerMenu() {
  return useMenuState((s) => s.menu) ? <ServerMenu /> : null;
}
export function ChannelSeH() {
  return (
    <>
      <header className="se-h sy-page-head">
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
        <h1>서버 설정 및 규칙</h1>
        <span className="grow" />
        <span className="esc">
          <button
            className="ib"
            type="button"
            aria-label="서버 설정 닫기"
            data-return=""
            data-go="channel-text"
          >
            <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
              <use href="/artwork.svg#ga233ce88ca" />
            </svg>
          </button>
          <span aria-hidden="true">ESC</span>
        </span>
        <PartyAccountTools />
      </header>
    </>
  );
}
export function ChannelNavigation() {
  return (
    <>
      <div className="sy-tree sy-settings-nav">
        <div className="se se-side">
          <nav aria-label="설정">
            <button type="button" className="hsr">
              <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                <use href="/artwork.svg#g9209ec9a2a" />
              </svg>
              <span>설정 찾기</span>
            </button>
            <p className="gh">새벽 배그단</p>
            <button type="button" className="se-i on" data-go="server-options">
              <span>서버 설정</span>
            </button>
            <button type="button" className="se-i" data-go="members">
              <span>멤버</span>
            </button>
            <button type="button" className="se-i" data-go="roles">
              <span>역할</span>
            </button>
            <button type="button" className="se-i" data-go="server-invites">
              <span>초대 링크</span>
            </button>
            <button type="button" className="se-i" data-go="glossary">
              <span>용어집</span>
            </button>
            <p className="gh">안전</p>
            <button type="button" className="se-i" data-go="automod">
              <span>자동 관리</span>
            </button>
            <button type="button" className="se-i" data-go="review">
              <span>신고 검토</span>
            </button>
            <button type="button" className="se-i" data-go="bans">
              <span>차단 목록</span>
            </button>
            <button type="button" className="se-i" data-go="audit">
              <span>감사 로그</span>
            </button>
          </nav>
        </div>
      </div>
    </>
  );
}
export function ChannelPhX() {
  return (
    <>
      <div className="ph-x">
        <button type="button" className="hsr" data-go="search">
          <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
            <use href="/artwork.svg#g9209ec9a2a" />
          </svg>
          <span>메시지 검색</span>
        </button>
        <button
          className="ib"
          type="button"
          aria-label="알림 설정"
          data-go="set-notify"
        >
          <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
            <use href="/artwork.svg#g9315e22435" />
          </svg>
        </button>
        <button
          className="ib"
          type="button"
          aria-label="멤버"
          data-ui="members"
        >
          <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
            <use href="/artwork.svg#ga96d0c3a68" />
          </svg>
        </button>
        <button
          className="ib"
          type="button"
          aria-label="서버 설정"
          data-go="server-options"
        >
          <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
            <use href="/artwork.svg#ge05eefd2d6" />
          </svg>
        </button>
      </div>
    </>
  );
}
export function ChannelGtL() {
  return (
    <>
      <section className="gt-l t-b">
        <p className="brand">
          <img className="pp-lockup" src="/wordmark.svg" alt="PingPong" />
        </p>
        <div className="x-gp">
          <div className="gt-sv">
            <p className="rw">
              <span className="sq">
                <svg className="em" viewBox="0 0 40 40" aria-hidden="true">
                  <use href="/artwork.svg#g5216a89c75" />
                </svg>
              </span>
              <b>새벽 배그단</b>
            </p>
            <ul className="">
              <li>
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#g515dd9799d" />
                </svg>
                공지
              </li>
              <li>
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#g9e880b3e49" />
                </svg>
                파티 모집
              </li>
              <li>
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#g4b74248cab" />
                </svg>
                로비
              </li>
            </ul>
          </div>
        </div>
      </section>
    </>
  );
}
