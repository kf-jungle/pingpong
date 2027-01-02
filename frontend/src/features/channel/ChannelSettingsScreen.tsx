import { ChannelPermissionEditor } from "./ChannelPermissionEditor";
import type { PermissionSettings } from "./channelPermissionApi";
import { Agent } from "../agent/Agent";
import { CallCorner } from "../call/Controls";
import { ChannelServerMenu, PartyAccountTools } from "../../shared/layouts";
import { read, update, useDemo } from "../../app/store";
// 이 화면은 DevRoutes 전용이다. 시안 채널 이름은 서버 요청이나 회원 식별에 쓰지 않는다.
const examples = new Map<string, PermissionSettings>();
const initial: PermissionSettings = {
  privateChannel: true,
  configured: true,
  rules: [
    { target: "role:staff", action: "read", allowed: true },
    { target: "role:staff", action: "write", allowed: true },
  ],
};
const targets = [
  { id: "admin", name: "관리자", kind: "기본 역할" },
  { id: "role:staff", name: "운영진", kind: "역할" },
  { id: "role:dev", name: "개발자", kind: "역할" },
  { id: "everyone", name: "모두", kind: "서버 멤버" },
  { id: "user:demo", name: "민재", kind: "개인" },
];
export function ChannelSettingsScreen() {
  const channel = useDemo((s) => s.settingsChannel) || "운영진";
  const menuOpen = useDemo((s) => s.menu);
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
                  aria-expanded={menuOpen}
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
                      <svg
                        className="ic"
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                      >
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
              <CallCorner />
            </aside>
          </div>
        </section>
        <section
          className="rg t-m sqr"
          onClickCapture={() => {
            // 편집기 버튼은 공통 시안 클릭 처리를 건너뛰므로 메뉴부터 닫는다.
            if (read().menu) update({ menu: false });
          }}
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
                  <h1>{channel} 채널 권한</h1>
                  <span className="grow" />
                  <span className="esc">
                    <button
                      className="ib"
                      type="button"
                      aria-label="서버 설정 닫기"
                      data-return=""
                      data-go="channel-text"
                    >
                      <svg
                        className="ic"
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                      >
                        <use href="/artwork.svg#ga233ce88ca" />
                      </svg>
                    </button>
                    <span aria-hidden="true">ESC</span>
                  </span>
                  <PartyAccountTools />
                </header>
                <ChannelPermissionEditor
                  key={channel}
                  initial={examples.get(channel) ?? initial}
                  targets={targets}
                  owner={
                    new URLSearchParams(window.location.search).get(
                      "preview",
                    ) !== "member"
                  }
                  save={async (settings) => {
                    examples.set(channel, settings);
                  }}
                >
                  <div className="set far">
                    <div className="grow">
                      <p>채널 삭제</p>
                      <p className="mut">
                        메시지와 파일이 함께 지워지고 되돌릴 수 없습니다. 다음
                        화면에서 한 번 더 확인합니다.
                      </p>
                    </div>
                    <button
                      className="btn qui dg"
                      type="button"
                      data-go="channel-delete"
                    >
                      <svg
                        className="ic"
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                      >
                        <use href="/artwork.svg#gf9001af100" />
                      </svg>
                      채널 삭제
                    </button>
                  </div>
                </ChannelPermissionEditor>
              </div>
            </div>
          </div>
        </section>
      </div>
      <Agent />
    </>
  );
}
