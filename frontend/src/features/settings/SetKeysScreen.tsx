import { Agent } from "../agent/Agent";
import { CallCorner } from "../call/Controls";
import { ChannelServerMenu, PartyAccountTools } from "../../shared/layouts";
export function SetKeysScreen() {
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
                    <button type="button" className="se-i" data-go="set-notify">
                      <span>알림</span>
                    </button>
                    <button
                      type="button"
                      className="se-i"
                      data-go="set-display"
                    >
                      <span>화면</span>
                    </button>
                    <button
                      type="button"
                      className="se-i on"
                      data-go="set-keys"
                    >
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
                  <h1>단축키</h1>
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
                  <div className="pp-row">
                    <div>
                      <b>AI 에이전트 호출</b>
                      <p className="pp-note">F7</p>
                    </div>
                    <button
                      className="btn qui"
                      type="button"
                      data-go="set-agent"
                    >
                      바꾸기
                    </button>
                  </div>
                  <table className="tb">
                    <thead>
                      <tr>
                        <th>동작</th>
                        <th>키</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td className="str">마이크 끄기와 켜기</td>
                        <td>
                          <span className="kbd">F8</span>
                        </td>
                        <td style={{ textAlign: "right" }}>
                          <button className="btn qui" type="button">
                            바꾸기
                          </button>
                        </td>
                      </tr>
                      <tr>
                        <td className="str">듣기 끄기와 켜기</td>
                        <td>
                          <span className="kbd">F10</span>
                        </td>
                        <td style={{ textAlign: "right" }}>
                          <button className="btn qui" type="button">
                            바꾸기
                          </button>
                        </td>
                      </tr>
                      <tr>
                        <td className="str">내 통역 끄기와 켜기</td>
                        <td>
                          <span className="kbd">F9</span>
                        </td>
                        <td style={{ textAlign: "right" }}>
                          <button className="btn qui" type="button">
                            바꾸기
                          </button>
                        </td>
                      </tr>
                      <tr>
                        <td className="str">자막 보이기</td>
                        <td>
                          <span className="kbd">Ctrl</span>{" "}
                          <span className="kbd">Shift</span>{" "}
                          <span className="kbd">S</span>
                          <p className="err" role="alert">
                            <svg
                              className="ic"
                              viewBox="0 0 24 24"
                              aria-hidden="true"
                            >
                              <use href="/artwork.svg#gfdad0b8ebc" />
                            </svg>
                            배틀그라운드의 저장 키와 겹칩니다. 다른 키로
                            바꾸세요.
                          </p>
                        </td>
                        <td style={{ textAlign: "right" }}>
                          <button className="btn qui" type="button">
                            바꾸기
                          </button>
                        </td>
                      </tr>
                      <tr>
                        <td className="str">메시지 검색</td>
                        <td>
                          <span className="kbd">Ctrl</span>{" "}
                          <span className="kbd">F</span>
                        </td>
                        <td style={{ textAlign: "right" }}>
                          <button className="btn qui" type="button">
                            바꾸기
                          </button>
                        </td>
                      </tr>
                      <tr>
                        <td className="str">통화에서 나가기</td>
                        <td>
                          <span className="inp foc" style={{ width: "260px" }}>
                            <span className="ph">누를 키를 입력하세요</span>
                          </span>
                        </td>
                        <td style={{ textAlign: "right" }}>
                          <button className="btn qui" type="button">
                            취소
                          </button>
                        </td>
                      </tr>
                    </tbody>
                  </table>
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
