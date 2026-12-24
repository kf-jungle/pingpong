import { Agent } from "../agent/Agent";
import { CallCorner } from "../call/Controls";
import {
  ChannelNavigation,
  ChannelSeH,
  ChannelServerMenu,
} from "../../shared/layouts";
export function ServerOptionsScreen() {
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
              <ChannelNavigation />
              <CallCorner />
            </aside>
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
            <div className="se se-one">
              <div className="se-m">
                <ChannelSeH />
                <div className="se-b">
                  <div className="pp-stack">
                    <div className="pp-row">
                      <div>
                        <b>배틀그라운드 서버</b>
                        <p className="pp-note">멤버 · 기본 템플릿</p>
                      </div>
                    </div>
                    <div className="pp-row">
                      <div>
                        <b>대표 게임</b>
                        <p className="pp-note">
                          배틀그라운드 게임 모드 · 자동 용어집 적용
                        </p>
                      </div>
                    </div>
                    <div className="pp-row">
                      <div>
                        <b>서버 규칙</b>
                        <p className="pp-note">
                          팀원을 존중하고 개인 정보를 공유하지 마세요.
                        </p>
                      </div>
                    </div>
                    <div className="pp-row">
                      <div>
                        <b>환영 메시지</b>
                        <p className="pp-note">
                          환영합니다. 함께할 파티를 골라 보세요.
                        </p>
                      </div>
                    </div>
                    <div className="pp-row">
                      <div>
                        <b>채팅 카테고리</b>
                        <p className="pp-note">
                          위아래로 순서를 바꾸거나 채널을 분류할 수 있어요.
                        </p>
                      </div>
                    </div>
                    <div className="pp-info" data-catid="0">
                      <div className="pp-row">
                        <div>
                          <b>채팅 채널</b>
                          <p className="pp-note">일반 · 잡담</p>
                        </div>
                      </div>
                    </div>
                    <p className="pp-note">
                      관리자만 수정할 수 있어요. 서버 전환 메뉴에서 직접 만든
                      서버나 관리자 표시가 있는 서버를 선택해 주세요.
                    </p>
                    <button
                      type="button"
                      className="sy-item"
                      data-go="server-invites"
                    >
                      <svg
                        className="ic"
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                      >
                        <use href="/artwork.svg#g84bed30459" />
                      </svg>
                      초대 링크 관리
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>
      <Agent />
    </>
  );
}
