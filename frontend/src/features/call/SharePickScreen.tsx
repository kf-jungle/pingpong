import { VoiceRoomLayout } from "../../shared/layouts";
export function SharePickScreen() {
  return (
    <>
      <VoiceRoomLayout />
      <div className="scrim dv-mid">
        <section
          className="dlg t-r w7"
          role="dialog"
          aria-label="무엇을 보여 줄까요?"
        >
          <header className="dlg-h">
            <div className="grow">
              <h2>무엇을 보여 줄까요?</h2>
            </div>
            <button
              className="ib"
              type="button"
              aria-label="닫기"
              data-return=""
              data-go="party-call"
            >
              <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                <use href="/artwork.svg#ga233ce88ca" />
              </svg>
            </button>
          </header>
          <div className="dlg-b">
            <div className="seg">
              <button type="button" className="on" aria-pressed="true">
                게임
              </button>
              <button type="button" className="" aria-pressed="false">
                앱 창
              </button>
              <button type="button" className="" aria-pressed="false">
                전체 화면
              </button>
            </div>
            <div
              role="radiogroup"
              aria-label="공유할 화면"
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(3, 1fr)",
                rowGap: "16px",
                columnGap: "16px",
              }}
            >
              <button
                type="button"
                role="radio"
                aria-checked="true"
                className="col"
                style={{ rowGap: "8px", columnGap: "8px" }}
              >
                <span
                  className="pic"
                  style={{
                    marginTop: "0px",
                    marginRight: "0px",
                    marginBottom: "0px",
                    marginLeft: "0px",
                    width: "100%",
                    height: "124px",
                    boxShadow: "0 0 0 2px var(--accent-text)",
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
                <span className="t sm str">PUBG: BATTLEGROUNDS</span>
              </button>
              <button
                type="button"
                role="radio"
                aria-checked="false"
                className="col"
                style={{ rowGap: "8px", columnGap: "8px" }}
              >
                <span
                  className="pic"
                  style={{
                    marginTop: "0px",
                    marginRight: "0px",
                    marginBottom: "0px",
                    marginLeft: "0px",
                    width: "100%",
                    height: "124px",
                  }}
                >
                  <svg
                    className="art-s"
                    viewBox="0 0 480 270"
                    preserveAspectRatio="xMidYMid slice"
                    aria-hidden="true"
                  >
                    <use href="/artwork.svg#g061a9f4d94" />
                  </svg>
                </span>
                <span className="t sm">지도 메모</span>
              </button>
              <button
                type="button"
                role="radio"
                aria-checked="false"
                className="col"
                style={{ rowGap: "8px", columnGap: "8px" }}
              >
                <span
                  className="pic"
                  style={{
                    marginTop: "0px",
                    marginRight: "0px",
                    marginBottom: "0px",
                    marginLeft: "0px",
                    width: "100%",
                    height: "124px",
                  }}
                >
                  <span
                    style={{
                      display: "grid",
                      alignItems: "center",
                      justifyItems: "center",
                      height: "100%",
                    }}
                  >
                    <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                      <use href="/artwork.svg#g26e08e6e00" />
                    </svg>
                  </span>
                </span>
                <span className="t sm">브라우저</span>
              </button>
            </div>
            <div className="two">
              <div className="fld">
                <span className="lb">화질</span>
                <div className="seg">
                  <button type="button" className="" aria-pressed="false">
                    720p
                  </button>
                  <button type="button" className="on" aria-pressed="true">
                    1080p
                  </button>
                  <button type="button" className="" aria-pressed="false">
                    1440p
                  </button>
                </div>
              </div>
              <div className="fld">
                <span className="lb">초당 프레임</span>
                <div className="seg">
                  <button type="button" className="" aria-pressed="false">
                    30
                  </button>
                  <button type="button" className="on" aria-pressed="true">
                    60
                  </button>
                </div>
              </div>
            </div>
            <div className="set" style={{ minHeight: "0px" }}>
              <div className="grow">
                <p>게임 소리도 함께 보내기</p>
              </div>
              <button
                className="sw"
                type="button"
                role="switch"
                aria-checked="true"
                aria-label="게임 소리 함께 보내기"
              />
            </div>
          </div>
          <footer className="dlg-f">
            <button
              className="row sm grow"
              type="button"
              role="checkbox"
              aria-checked="true"
            >
              <span className="ck on">
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#g614b95e7d4" />
                </svg>
              </span>
              다음에도 이 설정 쓰기
            </button>
            <button
              className="btn qui"
              type="button"
              data-return=""
              data-go="party-call"
            >
              취소
            </button>
            <button className="btn pri" type="button" data-go="watch">
              <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                <use href="/artwork.svg#g2df816eedf" />
              </svg>
              방송 시작
            </button>
          </footer>
        </section>
      </div>
    </>
  );
}
