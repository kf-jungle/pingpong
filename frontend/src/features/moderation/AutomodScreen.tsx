import { Agent } from "../agent/Agent";
import { CallCorner } from "../call/Controls";
import { ChannelServerMenu, PartyAccountTools } from "../../shared/layouts";
export function AutomodScreen() {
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
                    <button type="button" className="se-i on" data-go="automod">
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
                  <h1>자동 관리</h1>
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
                <div className="se-b">
                  <div>
                    <p className="h2">채팅</p>
                    <div className="set">
                      <div className="grow">
                        <p>금지어</p>
                        <p className="mut sm">32개 등록됨</p>
                      </div>
                      <button className="btn qui" type="button">
                        목록 고치기
                      </button>
                      <button
                        className="sw"
                        type="button"
                        role="switch"
                        aria-checked="true"
                        aria-label="금지어"
                      />
                    </div>
                    <div className="set">
                      <div className="grow">
                        <p>도배와 스팸</p>
                        <p className="mut sm">10초에 5개 넘게 보내면</p>
                      </div>
                      <div style={{ width: "168px" }}>
                        <div className="inp">
                          <span className="grow t">글 막기</span>
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
                            <use href="/artwork.svg#ge28539fde2" />
                          </svg>
                        </div>
                      </div>
                      <button
                        className="sw"
                        type="button"
                        role="switch"
                        aria-checked="true"
                        aria-label="도배와 스팸"
                      />
                    </div>
                    <div className="set">
                      <div className="grow">
                        <p>의심스러운 링크</p>
                      </div>
                      <div style={{ width: "168px" }}>
                        <div className="inp">
                          <span className="grow t">검토로 보내기</span>
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
                            <use href="/artwork.svg#ge28539fde2" />
                          </svg>
                        </div>
                      </div>
                      <button
                        className="sw"
                        type="button"
                        role="switch"
                        aria-checked="true"
                        aria-label="의심스러운 링크"
                      />
                    </div>
                  </div>
                  <div>
                    <p className="h2">음성</p>
                    <div className="set">
                      <div className="grow">
                        <p>욕설, 혐오, 괴롭힘 찾기</p>
                        <p className="mut sm">
                          게임 안에서 쓰는 말과 누구에게 한 말인지를 함께
                          봅니다.
                        </p>
                      </div>
                      <button
                        className="sw"
                        type="button"
                        role="switch"
                        aria-checked="true"
                        aria-label="음성 유해 표현 찾기"
                      />
                    </div>
                    <div className="set">
                      <div className="grow">
                        <p>찾았을 때</p>
                        <p className="mut sm">
                          원음은 그대로 전달되고, 자동으로 제재하지는 않습니다.
                        </p>
                      </div>
                      <div style={{ width: "248px" }}>
                        <div className="inp">
                          <span className="grow t">
                            발언자 경고, 관리자 알림
                          </span>
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
                            <use href="/artwork.svg#ge28539fde2" />
                          </svg>
                        </div>
                      </div>
                    </div>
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
