import { Agent } from "../agent/Agent";
import { PartyAccountTools } from "../../shared/layouts";
import { ServerSidebar } from "../workspace/ServerSidebar";
export function RoundReportScreen() {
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
                    <use href="/artwork.svg#g0e891eb18e" />
                  </svg>
                  <h1>이번 판 통역</h1>
                  <span className="mut t">21:04부터 21:31까지, 발화 86건</span>
                </div>
                <div className="ph-x">
                  <button
                    className="btn qui"
                    type="button"
                    data-go="party-call"
                  >
                    통화로 돌아가기
                  </button>
                </div>
                <PartyAccountTools />
              </header>
              <div className="pg-s">
                <div className="pad col">
                  <section className="pa-review">
                    <h2>통역 확인 요청</h2>
                    <p className="mut">남아 있는 확인 요청이 없어요.</p>
                  </section>
                  <div
                    className="row"
                    style={{
                      rowGap: "56px",
                      columnGap: "56px",
                      alignItems: "end",
                    }}
                  >
                    <div>
                      <p className="mut">말이 끝나고 첫 번역음까지</p>
                      <p className="h1 xl num">0.9초</p>
                    </div>
                    <div>
                      <p className="mut">가장 느린 5%</p>
                      <p className="h1 num">1.6초</p>
                    </div>
                    <div>
                      <p className="mut">핵심 내용이 끝나기까지</p>
                      <p className="h1 num">2.1초</p>
                    </div>
                  </div>
                  <div>
                    <div className="row g16 sm" style={{ marginBottom: "8px" }}>
                      <h2 className="h2 grow">언어별 구간</h2>
                      <span>
                        <i className="lg" />
                        인식
                      </span>
                      <span>
                        <i className="lg" />
                        번역
                      </span>
                      <span>
                        <i className="lg" />
                        합성과 재생
                      </span>
                    </div>
                    <table className="tb">
                      <tbody>
                        <tr>
                          <td className="str">영어 → 한국어</td>
                          <td style={{ width: "46%" }}>
                            <span className="bar">
                              <i className="b1" style={{ width: "22%" }} />
                              <i className="b2" style={{ width: "18%" }} />
                              <i className="b3" style={{ width: "25%" }} />
                            </span>
                          </td>
                          <td className="num">0.8초</td>
                        </tr>
                        <tr>
                          <td className="str">일본어 → 한국어</td>
                          <td style={{ width: "46%" }}>
                            <span className="bar">
                              <i className="b1" style={{ width: "24%" }} />
                              <i className="b2" style={{ width: "16%" }} />
                              <i className="b3" style={{ width: "30%" }} />
                            </span>
                          </td>
                          <td className="num">0.9초</td>
                        </tr>
                        <tr>
                          <td className="str">중국어 → 한국어</td>
                          <td style={{ width: "46%" }}>
                            <span className="bar">
                              <i className="b1" style={{ width: "30%" }} />
                              <i className="b2" style={{ width: "22%" }} />
                              <i className="b3" style={{ width: "38%" }} />
                            </span>
                          </td>
                          <td className="num">1.2초</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                  <div>
                    <h2 className="h2" style={{ marginBottom: "8px" }}>
                      전달하지 못한 말 3건
                    </h2>
                    <table className="tb">
                      <thead>
                        <tr>
                          <th>시각</th>
                          <th>말한 사람</th>
                          <th>멈춘 단계</th>
                          <th>처리</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td className="num">21:12:08</td>
                          <td>
                            <span lang="zh">小雨</span>
                          </td>
                          <td>인식 누락, 총소리와 겹침</td>
                          <td>다시 말해 전달됨</td>
                        </tr>
                        <tr>
                          <td className="num">21:19:44</td>
                          <td>Alex</td>
                          <td>문장 분할 오류</td>
                          <td>두 문장으로 나뉨</td>
                        </tr>
                        <tr>
                          <td className="num">21:26:31</td>
                          <td>Haruto</td>
                          <td>합성 실패</td>
                          <td>자막으로 전달</td>
                        </tr>
                      </tbody>
                    </table>
                    <p className="hint" style={{ marginTop: "8px" }}>
                      통역 확인을 요청한 문장은 이번 판 기록에서 확인할 수
                      있어요. 임시 음성방은 종료 시 기록도 삭제돼요.
                    </p>
                  </div>
                  <div className="pp-candidate" data-candidate="0/4">
                    <span>이번 판에 3번 나온 표현</span>
                    <b>딸피</b>
                    <p className="pp-note">체력이 거의 남지 않은 상태</p>
                    <div>
                      <button
                        type="button"
                        className="btn qui"
                        data-pp="accept-term"
                      >
                        뜻 확인
                      </button>
                      <button
                        type="button"
                        className="btn qui"
                        data-pp="reject-term"
                      >
                        건너뛰기
                      </button>
                    </div>
                  </div>
                  <details className="pp-report">
                    <summary>통역 처리량과 비용 · 시연 데이터</summary>
                    <p className="pp-note">
                      이 방 · 총 38건 중 37건 완료, 1건 연결 지연 · API $0.04 ·
                      GPU $0.12
                    </p>
                    <p className="pp-note">
                      원음과 대화 전문은 품질 통계에 저장하지 않아요.
                    </p>
                  </details>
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
