import { useDemo, recruiting, servers } from "../../app/store";
import { Agent } from "../agent/Agent";
import { CodeInput } from "../onboarding/CodeInput";
import { PartyAccountTools, PartyRegion } from "../../shared/layouts";
export function HomeScreen() {
  const rooms = useDemo((s) => s.rooms);
  const teamCount = (index: number) =>
    rooms.filter(
      (r) => (r.server ?? servers[0]) === servers[index] && recruiting(r),
    ).length;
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
        <PartyRegion />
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
                    <use href="/artwork.svg#ge5c7a0ac8a" />
                  </svg>
                  <h1>파티 찾기</h1>
                </div>
                <div className="ph-x">
                  <button
                    className="ib"
                    type="button"
                    aria-label="친구"
                    data-go="friends"
                  >
                    <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                      <use href="/artwork.svg#ga96d0c3a68" />
                    </svg>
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
                </div>
                <PartyAccountTools />
              </header>
              <div className="mk2 directory-intro">
                <div>
                  <h2>게임 서버</h2>
                  <p className="mut">
                    서버에 들어가서 파티를 고르거나 직접 만들어 보세요.
                  </p>
                </div>
                <div className="entry-code">
                  <div className="fld">
                    <span className="lb">초대 코드</span>
                    <label className="inp cdi foc">
                      <span className="code-slots">
                        <CodeInput locked={false} />
                        <span aria-hidden="true" className="code-rest">
                          ___-___
                        </span>
                      </span>
                    </label>
                  </div>
                  <button className="btn" type="button" data-go="guest">
                    <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                      <use href="/artwork.svg#g84bed30459" />
                    </svg>
                    초대 링크로 입장
                  </button>
                </div>
              </div>
              <div className="fb" role="group" aria-label="게임">
                <button
                  type="button"
                  data-pickgame="-1"
                  aria-pressed="true"
                  className="on"
                >
                  전체
                </button>
                <button
                  type="button"
                  data-pickgame="0"
                  aria-pressed="false"
                  className=""
                >
                  배틀그라운드
                </button>
                <button
                  type="button"
                  data-pickgame="1"
                  aria-pressed="false"
                  className=""
                >
                  오버워치 2
                </button>
                <button
                  type="button"
                  data-pickgame="2"
                  aria-pressed="false"
                  className=""
                >
                  발로란트
                </button>
                <button
                  type="button"
                  data-pickgame="3"
                  aria-pressed="false"
                  className=""
                >
                  리그 오브 레전드
                </button>
                <button
                  type="button"
                  data-pickgame="4"
                  aria-pressed="false"
                  className=""
                >
                  로스트아크
                </button>
                <button
                  type="button"
                  data-pickgame="5"
                  aria-pressed="false"
                  className=""
                >
                  마인크래프트
                </button>
              </div>
              <div className="pg-b">
                <ul className="x-cards rev-games server-games">
                  <li data-directory="0">
                    <span className="art">
                      <svg
                        className="art-s"
                        viewBox="0 0 480 270"
                        preserveAspectRatio="xMidYMid slice"
                        aria-hidden="true"
                      >
                        <use href="/artwork.svg#g88ae04a949" />
                      </svg>
                    </span>
                    <div>
                      <div className="server-label">
                        <b>배틀그라운드</b>
                        <span className="rev-verified">
                          <svg
                            viewBox="0 0 20 20"
                            width="16"
                            height="16"
                            aria-hidden="true"
                          >
                            <use href="/artwork.svg#ge180a57977" />
                          </svg>
                          공식
                        </span>
                      </div>
                      <p>모집 중인 파티 {teamCount(0)}팀</p>
                      <button
                        type="button"
                        className="btn"
                        data-server="0"
                        data-tab="board"
                        data-go="channel-text"
                      >
                        서버 입장
                        <svg
                          className="ic"
                          viewBox="0 0 24 24"
                          aria-hidden="true"
                        >
                          <use href="/artwork.svg#gd5f829ba4b" />
                        </svg>
                      </button>
                    </div>
                  </li>
                  <li data-directory="1">
                    <span className="art">
                      <svg
                        className="art-s"
                        viewBox="0 0 480 270"
                        preserveAspectRatio="xMidYMid slice"
                        aria-hidden="true"
                      >
                        <use href="/artwork.svg#gf1e01dc85c" />
                      </svg>
                    </span>
                    <div>
                      <div className="server-label">
                        <b>오버워치 2</b>
                        <span className="rev-verified">
                          <svg
                            viewBox="0 0 20 20"
                            width="16"
                            height="16"
                            aria-hidden="true"
                          >
                            <use href="/artwork.svg#ge180a57977" />
                          </svg>
                          공식
                        </span>
                      </div>
                      <p>모집 중인 파티 {teamCount(1)}팀</p>
                      <button
                        type="button"
                        className="btn"
                        data-server="1"
                        data-tab="board"
                        data-go="channel-text"
                      >
                        서버 입장
                        <svg
                          className="ic"
                          viewBox="0 0 24 24"
                          aria-hidden="true"
                        >
                          <use href="/artwork.svg#gd5f829ba4b" />
                        </svg>
                      </button>
                    </div>
                  </li>
                  <li data-directory="2">
                    <span className="art">
                      <svg
                        className="art-s"
                        viewBox="0 0 480 270"
                        preserveAspectRatio="xMidYMid slice"
                        aria-hidden="true"
                      >
                        <use href="/artwork.svg#g17e2324cc4" />
                      </svg>
                    </span>
                    <div>
                      <div className="server-label">
                        <b>발로란트</b>
                        <span className="rev-verified">
                          <svg
                            viewBox="0 0 20 20"
                            width="16"
                            height="16"
                            aria-hidden="true"
                          >
                            <use href="/artwork.svg#ge180a57977" />
                          </svg>
                          공식
                        </span>
                      </div>
                      <p>모집 중인 파티 {teamCount(2)}팀</p>
                      <button
                        type="button"
                        className="btn"
                        data-server="2"
                        data-tab="board"
                        data-go="channel-text"
                      >
                        서버 입장
                        <svg
                          className="ic"
                          viewBox="0 0 24 24"
                          aria-hidden="true"
                        >
                          <use href="/artwork.svg#gd5f829ba4b" />
                        </svg>
                      </button>
                    </div>
                  </li>
                  <li data-directory="3">
                    <span className="art">
                      <svg
                        className="art-s"
                        viewBox="0 0 480 270"
                        preserveAspectRatio="xMidYMid slice"
                        aria-hidden="true"
                      >
                        <use href="/artwork.svg#g41de987b77" />
                      </svg>
                    </span>
                    <div>
                      <div className="server-label">
                        <b>리그 오브 레전드</b>
                      </div>
                      <p>모집 중인 파티 {teamCount(3)}팀</p>
                      <button
                        type="button"
                        className="btn"
                        data-server="3"
                        data-tab="board"
                        data-go="channel-text"
                      >
                        서버 입장
                        <svg
                          className="ic"
                          viewBox="0 0 24 24"
                          aria-hidden="true"
                        >
                          <use href="/artwork.svg#gd5f829ba4b" />
                        </svg>
                      </button>
                    </div>
                  </li>
                  <li data-directory="4">
                    <span className="art">
                      <svg
                        className="art-s"
                        viewBox="0 0 480 270"
                        preserveAspectRatio="xMidYMid slice"
                        aria-hidden="true"
                      >
                        <use href="/artwork.svg#ge759261fb8" />
                      </svg>
                    </span>
                    <div>
                      <div className="server-label">
                        <b>로스트아크</b>
                      </div>
                      <p>모집 중인 파티 {teamCount(4)}팀</p>
                      <button
                        type="button"
                        className="btn"
                        data-server="4"
                        data-tab="board"
                        data-go="channel-text"
                      >
                        서버 입장
                        <svg
                          className="ic"
                          viewBox="0 0 24 24"
                          aria-hidden="true"
                        >
                          <use href="/artwork.svg#gd5f829ba4b" />
                        </svg>
                      </button>
                    </div>
                  </li>
                  <li data-directory="5">
                    <span className="art">
                      <svg
                        className="art-s"
                        viewBox="0 0 480 270"
                        preserveAspectRatio="xMidYMid slice"
                        aria-hidden="true"
                      >
                        <use href="/artwork.svg#gd58eee59a6" />
                      </svg>
                    </span>
                    <div>
                      <div className="server-label">
                        <b>마인크래프트</b>
                      </div>
                      <p>모집 중인 파티 {teamCount(5)}팀</p>
                      <button
                        type="button"
                        className="btn"
                        data-server="5"
                        data-tab="board"
                        data-go="channel-text"
                      >
                        서버 입장
                        <svg
                          className="ic"
                          viewBox="0 0 24 24"
                          aria-hidden="true"
                        >
                          <use href="/artwork.svg#gd5f829ba4b" />
                        </svg>
                      </button>
                    </div>
                  </li>
                </ul>
              </div>
            </div>
          </div>
        </section>
      </div>
      <Agent />
    </>
  );
}
