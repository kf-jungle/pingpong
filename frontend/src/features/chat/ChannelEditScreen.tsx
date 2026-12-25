import type { CSSProperties } from "react";
import { Agent } from "../agent/Agent";
import { MiniBar } from "../call/Controls";
import { ChatPageHeader, FriendsTools } from "../../shared/layouts";
import { ServerSidebar } from "../workspace/ServerSidebar";
export function ChannelEditScreen() {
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
              <ChatPageHeader />
              <MiniBar />
              <div className="pg-b">
                <div className="tx">
                  <ul className="tx-list sm" data-fit="s">
                    <li data-sender="ken" className="" data-post-key="row1">
                      <span className="av a36">
                        <i style={{ "--h": "var(--hue-2)" } as CSSProperties}>
                          <svg viewBox="0 0 40 40" aria-hidden="true">
                            <use href="/artwork.svg#g1d0dc15627" />
                          </svg>
                        </i>
                      </span>
                      <div className="mb">
                        <div className="hd1">
                          <span className="who">
                            <b>Kenji</b>
                            <span className="lang" data-l="JA">
                              JA
                            </span>
                          </span>
                          <time>20:18</time>
                        </div>
                        <p>
                          <a className="ac" href="#">
                            youtu.example/watch/ascent-smoke
                          </a>
                        </p>
                        <div
                          className="att"
                          style={{ width: "420px", alignItems: "flex-start" }}
                        >
                          <span
                            className="pic"
                            style={{
                              width: "120px",
                              height: "68px",
                              marginTop: "0px",
                              marginRight: "0px",
                              marginBottom: "0px",
                              marginLeft: "0px",
                              flexGrow: "0",
                              flexShrink: "0",
                              flexBasis: "auto",
                              borderTopLeftRadius: "4px",
                              borderTopRightRadius: "4px",
                              borderBottomRightRadius: "4px",
                              borderBottomLeftRadius: "4px",
                            }}
                          >
                            <svg
                              className="art-s"
                              viewBox="0 0 1440 900"
                              preserveAspectRatio="xMidYMid slice"
                              aria-hidden="true"
                            >
                              <use href="/artwork.svg#g3acf1331a2" />
                            </svg>
                          </span>
                          <div className="grow">
                            <p className="str sm">에란겔 연막 위치 12곳</p>
                            <p className="xs mut">
                              연막을 던지는 자리와 각도를 맵별로 정리한 영상
                            </p>
                          </div>
                        </div>
                        <div className="pa-post-state" />
                      </div>
                      <FriendsTools />
                    </li>
                    <li data-sender="yu" className="" data-post-key="row2">
                      <span className="av a36">
                        <i style={{ "--h": "var(--hue-4)" } as CSSProperties}>
                          <svg viewBox="0 0 40 40" aria-hidden="true">
                            <use href="/artwork.svg#ge2fe449171" />
                          </svg>
                        </i>
                      </span>
                      <div className="mb">
                        <div className="hd1">
                          <span className="who">
                            <b>
                              <span lang="zh">小雨</span>
                            </b>
                            <span className="lang" data-l="ZH">
                              ZH
                            </span>
                          </span>
                          <time>20:22</time>
                        </div>
                        <p>
                          <span lang="zh">今晚九点前我都在</span>
                        </p>
                        <p
                          className="row sm"
                          style={{ rowGap: "8px", columnGap: "8px" }}
                        >
                          <span className="dg">번역하지 못했습니다.</span>
                          <button className="btn lnk sm" type="button">
                            다시 번역
                          </button>
                        </p>
                        <div className="pa-post-state" />
                      </div>
                      <FriendsTools />
                    </li>
                    <li data-sender="min" className="" data-post-key="row3">
                      <span className="av a36">
                        <i style={{ "--h": "var(--hue-5)" } as CSSProperties}>
                          <svg viewBox="0 0 40 40" aria-hidden="true">
                            <use href="/artwork.svg#g45b96cb08a" />
                          </svg>
                        </i>
                      </span>
                      <div className="mb">
                        <div className="hd1">
                          <span className="who">
                            <b>민재</b>
                            <span className="lang" data-l="KO">
                              KO
                            </span>
                          </span>
                          <time>20:25</time>
                          <span className="xs mut">수정됨</span>
                        </div>
                        <p>
                          <b>밀베</b>
                          {"는 피하고 "}
                          <code>Alt+우클릭</code>으로 자유 시점 써 보세요
                        </p>
                        <div className="pa-post-state" />
                      </div>
                      <FriendsTools />
                    </li>
                    <li data-sender="me" className="gone" data-post-key="row4">
                      <span className="av a36">
                        <i style={{ "--h": "var(--hue-0)" } as CSSProperties}>
                          <svg viewBox="0 0 40 40" aria-hidden="true">
                            <use href="/artwork.svg#g41c20931cc" />
                          </svg>
                        </i>
                      </span>
                      <div className="mb">
                        <div className="hd1">
                          <span className="who">
                            <b>도윤</b>
                            <span className="lang" data-l="KO">
                              KO
                            </span>
                          </span>
                          <time>20:29</time>
                        </div>
                        <p>
                          <span className="mut">메시지를 지웠습니다.</span>
                        </p>
                        <button className="btn lnk" type="button">
                          되돌리기
                        </button>
                        <div className="pa-post-state" />
                      </div>{" "}
                      <div className="pa-msg-strip">
                        <button
                          className="sy-icon"
                          type="button"
                          data-react=""
                          aria-label="반응 남기기"
                        >
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
                            <use href="/artwork.svg#g567a650be7" />
                          </svg>
                        </button>
                        <button
                          className="sy-icon"
                          type="button"
                          data-msg-action="reply"
                          aria-label="답장"
                        >
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
                            <use href="/artwork.svg#gd425323bb8" />
                          </svg>
                        </button>
                      </div>
                      <button
                        type="button"
                        className="quick-more"
                        aria-label="메시지 더 보기"
                        data-quick=""
                        aria-haspopup="menu"
                        aria-expanded="false"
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
                    <li
                      data-sender="me"
                      className="hot cont"
                      data-post-key="row5"
                    >
                      <span className="av a36">
                        <i style={{ "--h": "var(--hue-0)" } as CSSProperties}>
                          <svg viewBox="0 0 40 40" aria-hidden="true">
                            <use href="/artwork.svg#g41c20931cc" />
                          </svg>
                        </i>
                      </span>
                      <div className="mb">
                        <div className="hd1">
                          <span className="who">
                            <b>도윤</b>
                            <span className="lang" data-l="KO">
                              KO
                            </span>
                          </span>
                          <time>20:31</time>
                        </div>
                        <div className="edx">
                          <div className="wr foc">
                            <span className="grow">
                              {"스쿼드 두 자리 남았어요. "}
                              <b>마이크 있는 분</b>이면 좋아요
                            </span>
                          </div>
                          <div className="rw">
                            <button
                              className="ib on"
                              type="button"
                              aria-label="굵게"
                            >
                              <svg
                                className="ic"
                                viewBox="0 0 24 24"
                                aria-hidden="true"
                              >
                                <use href="/artwork.svg#g9f841a7163" />
                              </svg>
                            </button>
                            <button
                              className="ib"
                              type="button"
                              aria-label="기울임"
                            >
                              <svg
                                className="ic"
                                viewBox="0 0 24 24"
                                aria-hidden="true"
                              >
                                <use href="/artwork.svg#gb27652ec0b" />
                              </svg>
                            </button>
                            <button
                              className="ib"
                              type="button"
                              aria-label="코드"
                            >
                              <svg
                                className="ic"
                                viewBox="0 0 24 24"
                                aria-hidden="true"
                              >
                                <use href="/artwork.svg#ge02a8fca12" />
                              </svg>
                            </button>
                            <button
                              className="ib"
                              type="button"
                              aria-label="목록"
                            >
                              <svg
                                className="ic"
                                viewBox="0 0 24 24"
                                aria-hidden="true"
                              >
                                <use href="/artwork.svg#gb6bde160d0" />
                              </svg>
                            </button>
                            <span className="end rw">
                              <button
                                className="btn qui"
                                type="button"
                                data-return=""
                                data-go="channel-text"
                              >
                                취소
                              </button>
                              <button
                                className="btn pri"
                                type="button"
                                data-return=""
                                data-go="channel-text"
                              >
                                저장
                              </button>
                            </span>
                          </div>
                          <p className="mut">
                            저장하면 영어, 일본어, 중국어 번역도 다시 만듭니다
                          </p>
                        </div>
                        <div className="rx">
                          <button
                            type="button"
                            className=""
                            aria-pressed="false"
                          >
                            {"🙋 "}
                            <span className="num">2</span>
                          </button>
                          <button
                            type="button"
                            className="on"
                            aria-pressed="true"
                          >
                            {"👍 "}
                            <span className="num">1</span>
                          </button>
                        </div>
                        <div className="pa-post-state" />
                      </div>{" "}
                      <div className="pa-msg-strip">
                        <button
                          className="sy-icon"
                          type="button"
                          data-react=""
                          aria-label="반응 남기기"
                        >
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
                            <use href="/artwork.svg#g567a650be7" />
                          </svg>
                        </button>
                        <button
                          className="sy-icon"
                          type="button"
                          data-msg-action="reply"
                          aria-label="답장"
                        >
                          <svg
                            className="ic"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
                            <use href="/artwork.svg#gd425323bb8" />
                          </svg>
                        </button>
                      </div>
                      <button
                        type="button"
                        className="quick-more"
                        aria-label="메시지 더 보기"
                        data-quick=""
                        aria-haspopup="menu"
                        aria-expanded="false"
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
                  <div className="cb">
                    <div className="wr">
                      <button
                        className="ib"
                        type="button"
                        aria-label="파일 올리기"
                        data-go="upload"
                      >
                        <svg
                          className="ic"
                          viewBox="0 0 24 24"
                          aria-hidden="true"
                        >
                          <use href="/artwork.svg#gf1600a2ef8" />
                        </svg>
                      </button>
                      <span className="ph t">일반에 메시지 보내기</span>
                      <button className="ib" type="button" aria-label="이모지">
                        <svg
                          className="ic"
                          viewBox="0 0 24 24"
                          aria-hidden="true"
                        >
                          <use href="/artwork.svg#g567a650be7" />
                        </svg>
                      </button>
                      <button
                        className="ib"
                        type="button"
                        aria-label="예약 전송"
                        data-go="schedule"
                      >
                        <svg
                          className="ic"
                          viewBox="0 0 24 24"
                          aria-hidden="true"
                        >
                          <use href="/artwork.svg#g333ab5ea7f" />
                        </svg>
                      </button>
                      <button type="button" className="snd">
                        <svg
                          className="ic"
                          viewBox="0 0 24 24"
                          aria-hidden="true"
                        >
                          <use href="/artwork.svg#gf929444d3a" />
                        </svg>
                        <span>보내기</span>
                      </button>
                    </div>
                    <p className="cb-n">
                      <svg
                        className="ic"
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                      >
                        <use href="/artwork.svg#gaf9882b168" />
                      </svg>
                      <span>
                        한국어로 쓰면 영어, 일본어, 중국어로 번역되어 보입니다
                      </span>
                    </p>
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
