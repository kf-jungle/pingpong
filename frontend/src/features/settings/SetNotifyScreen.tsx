import { Agent } from "../agent/Agent";
import { CallCorner } from "../call/Controls";
import { ChannelServerMenu, PartyAccountTools } from "../../shared/layouts";
export function SetNotifyScreen() {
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
                    <p className="gh">내 계정</p>
                    <button
                      type="button"
                      className="se-i"
                      data-go="set-profile"
                    >
                      <span>프로필</span>
                    </button>
                    <button
                      type="button"
                      className="se-i"
                      data-go="set-server-profile"
                    >
                      <span>서버별 프로필</span>
                    </button>
                    <button
                      type="button"
                      className="se-i"
                      data-go="set-account"
                    >
                      <span>계정과 로그인</span>
                    </button>
                    <button
                      type="button"
                      className="se-i"
                      data-go="set-privacy"
                    >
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
                    <button
                      type="button"
                      className="se-i"
                      data-go="set-myvoice"
                    >
                      <span>내 목소리</span>
                    </button>
                    <button type="button" className="se-i" data-go="set-agent">
                      <span>AI 에이전트</span>
                    </button>
                    <button type="button" className="se-i" data-go="set-camera">
                      <span>카메라</span>
                    </button>
                    <p className="gh">앱</p>
                    <button
                      type="button"
                      className="se-i on"
                      data-go="set-notify"
                    >
                      <span>알림</span>
                    </button>
                    <button
                      type="button"
                      className="se-i"
                      data-go="set-display"
                    >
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
                  <h1>알림</h1>
                  <span className="grow" />
                  <span className="esc">
                    <button
                      className="ib"
                      type="button"
                      aria-label="설정 닫기"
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
                    <div className="set">
                      <div className="grow">
                        <p>데스크톱 알림</p>
                      </div>
                      <button
                        className="sw"
                        type="button"
                        role="switch"
                        aria-checked="true"
                        aria-label="데스크톱 알림"
                      />
                    </div>
                    <div className="set">
                      <div className="grow">
                        <p>멘션 알림</p>
                        <p className="mut sm">
                          나를 부르거나 내 역할을 부른 글
                        </p>
                      </div>
                      <button
                        className="sw"
                        type="button"
                        role="switch"
                        aria-checked="true"
                        aria-label="멘션 알림"
                      />
                    </div>
                    <div className="set">
                      <div className="grow">
                        <p>통화 중에는 소리 끄기</p>
                      </div>
                      <button
                        className="sw"
                        type="button"
                        role="switch"
                        aria-checked="true"
                        aria-label="통화 중 소리 끄기"
                      />
                    </div>
                  </div>
                  <div>
                    <p className="h2">서버와 채널마다 다르게</p>
                    <table className="tb">
                      <thead>
                        <tr>
                          <th>위치</th>
                          <th>받을 알림</th>
                          <th />
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td>
                            <span className="row str">
                              <svg
                                viewBox="0 0 40 40"
                                width="24"
                                height="24"
                                aria-hidden="true"
                              >
                                <use href="/artwork.svg#g5216a89c75" />
                              </svg>
                              새벽 배그단
                            </span>
                          </td>
                          <td>
                            <div className="seg">
                              <button
                                type="button"
                                className=""
                                aria-pressed="false"
                              >
                                모두
                              </button>
                              <button
                                type="button"
                                className="on"
                                aria-pressed="true"
                              >
                                멘션만
                              </button>
                              <button
                                type="button"
                                className=""
                                aria-pressed="false"
                              >
                                끄기
                              </button>
                            </div>
                          </td>
                          <td style={{ textAlign: "right" }} />
                        </tr>
                        <tr>
                          <td>
                            <span
                              className="row"
                              style={{ paddingLeft: "32px" }}
                            >
                              #공지
                            </span>
                          </td>
                          <td>
                            <div className="seg">
                              <button
                                type="button"
                                className="on"
                                aria-pressed="true"
                              >
                                모두
                              </button>
                              <button
                                type="button"
                                className=""
                                aria-pressed="false"
                              >
                                멘션만
                              </button>
                              <button
                                type="button"
                                className=""
                                aria-pressed="false"
                              >
                                끄기
                              </button>
                            </div>
                          </td>
                          <td style={{ textAlign: "right" }}>
                            <button className="btn qui" type="button">
                              기본값으로
                            </button>
                          </td>
                        </tr>
                        <tr>
                          <td>
                            <span
                              className="row"
                              style={{ paddingLeft: "32px" }}
                            >
                              #일반
                            </span>
                          </td>
                          <td>
                            <div className="seg">
                              <button
                                type="button"
                                className=""
                                aria-pressed="false"
                              >
                                모두
                              </button>
                              <button
                                type="button"
                                className=""
                                aria-pressed="false"
                              >
                                멘션만
                              </button>
                              <button
                                type="button"
                                className="on"
                                aria-pressed="true"
                              >
                                끄기
                              </button>
                            </div>
                          </td>
                          <td style={{ textAlign: "right" }}>
                            <button className="btn qui" type="button">
                              기본값으로
                            </button>
                          </td>
                        </tr>
                        <tr>
                          <td>
                            <span className="row str">
                              <svg
                                viewBox="0 0 40 40"
                                width="24"
                                height="24"
                                aria-hidden="true"
                              >
                                <use href="/artwork.svg#g84c68bf0c0" />
                              </svg>
                              어센트 연구소
                            </span>
                          </td>
                          <td>
                            <div className="seg">
                              <button
                                type="button"
                                className=""
                                aria-pressed="false"
                              >
                                모두
                              </button>
                              <button
                                type="button"
                                className="on"
                                aria-pressed="true"
                              >
                                멘션만
                              </button>
                              <button
                                type="button"
                                className=""
                                aria-pressed="false"
                              >
                                끄기
                              </button>
                            </div>
                          </td>
                          <td style={{ textAlign: "right" }} />
                        </tr>
                        <tr>
                          <td>
                            <span className="row str">
                              <svg
                                viewBox="0 0 40 40"
                                width="24"
                                height="24"
                                aria-hidden="true"
                              >
                                <use href="/artwork.svg#g01faa9503e" />
                              </svg>
                              Night Owls
                            </span>
                          </td>
                          <td>
                            <div className="seg">
                              <button
                                type="button"
                                className=""
                                aria-pressed="false"
                              >
                                모두
                              </button>
                              <button
                                type="button"
                                className=""
                                aria-pressed="false"
                              >
                                멘션만
                              </button>
                              <button
                                type="button"
                                className="on"
                                aria-pressed="true"
                              >
                                끄기
                              </button>
                            </div>
                          </td>
                          <td style={{ textAlign: "right" }} />
                        </tr>
                      </tbody>
                    </table>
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
