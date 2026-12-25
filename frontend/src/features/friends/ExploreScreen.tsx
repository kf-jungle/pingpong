import { Agent } from "../agent/Agent";
import { MiniBar } from "../call/Controls";
import { PartyAccountTools, PartyRegion } from "../../shared/layouts";
export function ExploreScreen() {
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
                    <use href="/artwork.svg#g39194eed8c" />
                  </svg>
                  <h1>게임별 서버</h1>
                </div>
                <PartyAccountTools />
              </header>
              <MiniBar />
              <div className="pg-s">
                <div className="pad col frs">
                  <div className="row wrp">
                    <label className="inp find-server">
                      <svg
                        className="ic"
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                      >
                        <use href="/artwork.svg#g9209ec9a2a" />
                      </svg>
                      <input
                        type="search"
                        aria-label="게임이나 서버 이름"
                        placeholder="게임이나 서버 이름"
                        autoComplete="off"
                        defaultValue=""
                      />
                    </label>
                  </div>
                  <div className="fb" role="group" aria-label="게임">
                    <button type="button" aria-pressed="true" className="on">
                      전체
                    </button>
                    <button type="button" aria-pressed="false" className="">
                      배틀그라운드
                    </button>
                    <button type="button" aria-pressed="false" className="">
                      발로란트
                    </button>
                    <button type="button" aria-pressed="false" className="">
                      카운터 스트라이크
                    </button>
                    <button type="button" aria-pressed="false" className="">
                      {"오버워치 "}
                      <span className="num">2</span>
                    </button>
                  </div>
                  <div>
                    <p className="cat">참여 중 2</p>
                    <ul className="dsc">
                      <li>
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
                        <span className="rb">
                          <svg
                            className="em"
                            viewBox="0 0 40 40"
                            aria-hidden="true"
                          >
                            <use href="/artwork.svg#g5216a89c75" />
                          </svg>
                        </span>
                        <b className="t">새벽 배그단</b>
                        <p className="mut">배틀그라운드</p>
                        <p className="gin">
                          <span>
                            <i className="on" />
                            접속 8명
                          </span>
                          <span>음성 3개</span>
                          <span className="lang" data-l="KO">
                            KO
                          </span>
                          <span className="lang" data-l="EN">
                            EN
                          </span>
                          <span className="lang" data-l="JA">
                            JA
                          </span>
                        </p>
                        <button
                          className="btn blk"
                          type="button"
                          data-go="party-board"
                          data-directory-open=""
                        >
                          열기
                        </button>
                      </li>
                      <li>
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
                        <span className="rb">
                          <svg
                            className="em"
                            viewBox="0 0 40 40"
                            aria-hidden="true"
                          >
                            <use href="/artwork.svg#g84c68bf0c0" />
                          </svg>
                        </span>
                        <b className="t">어센트 연구소</b>
                        <p className="mut">발로란트</p>
                        <p className="gin">
                          <span>
                            <i className="on" />
                            접속 128명
                          </span>
                          <span>음성 6개</span>
                          <span className="lang" data-l="KO">
                            KO
                          </span>
                          <span className="lang" data-l="ZH">
                            ZH
                          </span>
                        </p>
                        <button
                          className="btn blk"
                          type="button"
                          data-go="party-board"
                          data-directory-open=""
                        >
                          열기
                        </button>
                      </li>
                    </ul>
                  </div>
                  <div>
                    <p className="cat">공개 서버 3</p>
                    <ul className="dsc">
                      <li>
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
                        <span className="rb">
                          <svg
                            className="em"
                            viewBox="0 0 40 40"
                            aria-hidden="true"
                          >
                            <use href="/artwork.svg#geaf987d837" />
                          </svg>
                        </span>
                        <b className="t">
                          <span lang="ja">週末ゲーム部</span>
                        </b>
                        <p className="mut">오버워치 2, 주말 저녁 8시부터</p>
                        <p className="gin">
                          <span>
                            <i className="on" />
                            접속 59명
                          </span>
                          <span>음성 2개</span>
                          <span className="lang" data-l="JA">
                            JA
                          </span>
                          <span className="lang" data-l="KO">
                            KO
                          </span>
                        </p>
                        <button className="btn blk" type="button">
                          참여
                        </button>
                      </li>
                      <li>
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
                        <span className="rb">
                          <svg
                            className="em"
                            viewBox="0 0 40 40"
                            aria-hidden="true"
                          >
                            <use href="/artwork.svg#gc37b9970f6" />
                          </svg>
                        </span>
                        <b className="t">
                          <span lang="zh">开黑小队</span>
                        </b>
                        <p className="mut">배틀그라운드, 처음이어도 괜찮아요</p>
                        <p className="gin">
                          <span>
                            <i className="on" />
                            접속 312명
                          </span>
                          <span>음성 9개</span>
                          <span className="lang" data-l="ZH">
                            ZH
                          </span>
                          <span className="lang" data-l="EN">
                            EN
                          </span>
                        </p>
                        <button className="btn blk" type="button">
                          참여
                        </button>
                      </li>
                      <li>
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
                        <span className="rb">
                          <svg
                            className="em"
                            viewBox="0 0 40 40"
                            aria-hidden="true"
                          >
                            <use href="/artwork.svg#g01faa9503e" />
                          </svg>
                        </span>
                        <b className="t">Mirage Only</b>
                        <p className="mut">카운터 스트라이크, 유럽 저녁 시간</p>
                        <p className="gin">
                          <span>
                            <i className="on" />
                            접속 86명
                          </span>
                          <span>음성 4개</span>
                          <span className="lang" data-l="EN">
                            EN
                          </span>
                        </p>
                        <button className="btn blk" type="button">
                          참여
                        </button>
                      </li>
                    </ul>
                  </div>
                  <p className="mut" hidden role="status">
                    검색 결과가 없어요.
                  </p>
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
