import { update } from "../../app/store";
import { CallCorner, MiniBar } from "../../features/call/Controls";
import { ChannelServerMenu } from "./channel";
import { ChatFeed, Composer } from "../../features/chat/Conversation";
import { ChatPageHeader2 } from "./chat";
import { VoiceRoomMain } from "./common";
import { PartyAccountTools } from "./party";
import { ServerSidebar } from "../../features/workspace/ServerSidebar";
export function AgentRegion() {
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
                  <p className="gh">내 계정</p>
                  <button type="button" className="se-i" data-go="set-profile">
                    <span>프로필</span>
                  </button>
                  <button
                    type="button"
                    className="se-i"
                    data-go="set-server-profile"
                  >
                    <span>서버별 프로필</span>
                  </button>
                  <button type="button" className="se-i" data-go="set-account">
                    <span>계정과 로그인</span>
                  </button>
                  <button type="button" className="se-i" data-go="set-privacy">
                    <span>개인정보와 차단</span>
                  </button>
                  <p className="gh">음성과 통역</p>
                  <button type="button" className="se-i" data-go="set-voice">
                    <span>마이크와 스피커</span>
                  </button>
                  <button
                    type="button"
                    className="se-i"
                    data-go="set-translate"
                  >
                    <span>통역 언어와 자막</span>
                  </button>
                  <button type="button" className="se-i" data-go="set-filter">
                    <span>번역 표현</span>
                  </button>
                  <button type="button" className="se-i" data-go="set-myvoice">
                    <span>내 목소리</span>
                  </button>
                  <button type="button" className="se-i on" data-go="set-agent">
                    <span>AI 에이전트</span>
                  </button>
                  <button type="button" className="se-i" data-go="set-camera">
                    <span>카메라</span>
                  </button>
                  <p className="gh">앱</p>
                  <button type="button" className="se-i" data-go="set-notify">
                    <span>알림</span>
                  </button>
                  <button type="button" className="se-i" data-go="set-display">
                    <span>화면</span>
                  </button>
                  <button type="button" className="se-i" data-go="set-keys">
                    <span>단축키</span>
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
export function AgentRegion2() {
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
            <div className="se-m">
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
                <h1>AI 에이전트</h1>
                <span className="grow" />
                <span className="esc">
                  <button
                    className="ib"
                    type="button"
                    aria-label="설정 닫기"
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
                <div className="pp-stack">
                  <div className="pp-row">
                    <div>
                      <b>AI 에이전트</b>
                      <p className="pp-note">명령과 답변은 나에게만 보여요.</p>
                    </div>
                    <button
                      type="button"
                      className="sy-toggle"
                      data-pp="assistant"
                      role="switch"
                      aria-label="AI 에이전트"
                      aria-checked="true"
                    >
                      <span>AI 에이전트</span>
                      <i />
                    </button>
                  </div>
                  <div className="pp-row">
                    <div>
                      <b>음성 호출</b>
                      <p className="pp-note">
                        “핑퐁아”로 시작하는 명령을 인식해요.
                      </p>
                    </div>
                    <label className="pp-check">
                      <input
                        type="checkbox"
                        name="wake"
                        defaultChecked
                        defaultValue="on"
                      />
                      호출어 사용
                    </label>
                  </div>
                  <div className="pp-row">
                    <div>
                      <b>호출 단축키</b>
                      <p className="pp-note">
                        통화 중에는 팀원에게 마이크 소리가 전달되지 않아요.
                      </p>
                    </div>
                    <select
                      className="rev-input"
                      name="shortcut"
                      aria-label="shortcut"
                      defaultValue="F7"
                    >
                      <option value="F7">F7</option>
                      <option value="F6">F6</option>
                      <option value="F4">F4</option>
                    </select>
                  </div>
                  <div className="pp-row">
                    <div>
                      <b>명령어</b>
                      <p className="pp-note">
                        오른쪽 아래 로봇을 눌러 대화하거나 채팅창에 / 를
                        입력하세요.
                      </p>
                    </div>
                    <button
                      type="button"
                      className="btn"
                      onClick={() => update({ agent: true, commandQuery: "" })}
                    >
                      명령어 보기
                    </button>
                  </div>
                  <div className="pp-row">
                    <div>
                      <b>대화 기록</b>
                      <p className="pp-note">
                        전원이 동의한 뒤에만 이 방의 텍스트를 임시 보관해요.
                      </p>
                    </div>
                    <button type="button" className="btn" data-pp="records">
                      기록 관리
                    </button>
                  </div>
                  <div className="pp-row">
                    <div>
                      <b>외부 플러그인 · 전적 조회 스킬</b>
                      <p className="pp-note">
                        게임명과 공개 닉네임만 사용해요. 대화나 음성은 전달하지
                        않아요.
                      </p>
                    </div>
                    <button type="button" className="btn" data-pp="plugin">
                      연결 설정
                    </button>
                  </div>
                  <div className="pp-info">
                    이 시안에서는 음성 예시와 입력한 문장으로 명령을 체험할 수
                    있어요. 실제 녹음이나 외부 전송은 하지 않아요.
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
export function AgentLayout() {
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
export function AgentLayout2() {
  return (
    <>
      <div
        className="gd"
        style={{
          gridTemplateColumns: "272px minmax(0px, 1fr)",
          gridTemplateRows: "minmax(0px, 1fr)",
          gridTemplateAreas: '"s m"',
        }}
        inert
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
        <VoiceRoomMain />
      </div>
    </>
  );
}
export function AgentHeader() {
  return (
    <>
      <header>
        <div className="pp-ai-title">
          <svg
            className="pp-robot"
            viewBox="0 0 28 28"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <use href="/artwork.svg#ga4ac249f42" />
          </svg>
          <strong>PingPong AI</strong>
        </div>
        <button
          className="sy-icon"
          type="button"
          data-pp="config"
          aria-label="AI 설정"
          title="AI 설정"
        >
          <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
            <use href="/artwork.svg#g1fe29a4cd7" />
          </svg>
        </button>
        <button
          className="sy-icon"
          type="button"
          data-pp="done"
          aria-label="채팅창 닫기"
          title="채팅창 닫기"
        >
          <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
            <use href="/artwork.svg#ga233ce88ca" />
          </svg>
        </button>
      </header>
    </>
  );
}
