import { ChannelLayout } from "../../shared/layouts";
export function ChannelCreateScreen() {
  return (
    <>
      <ChannelLayout />
      <div className="scrim dv-mid">
        <section className="dlg t-r w6" role="dialog" aria-label="채널 만들기">
          <header className="dlg-h">
            <div className="grow">
              <h2>채널 만들기</h2>
            </div>
            <button
              className="ib"
              type="button"
              aria-label="닫기"
              data-return=""
              data-go="channel-text"
            >
              <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                <use href="/artwork.svg#ga233ce88ca" />
              </svg>
            </button>
          </header>
          <div className="dlg-b">
            <div
              role="radiogroup"
              aria-label="채널 종류"
              className="col"
              style={{ rowGap: "8px", columnGap: "8px" }}
            >
              <button
                className="opt"
                type="button"
                role="radio"
                aria-checked="false"
                style={{ minHeight: "56px" }}
              >
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#g9e880b3e49" />
                </svg>
                <span className="grow">
                  <span className="str">텍스트</span>{" "}
                  <span className="sm mut" style={{ marginLeft: "8px" }}>
                    글과 파일을 주고받습니다.
                  </span>
                </span>
                <span className="ck rd">
                  <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                    <use href="/artwork.svg#g614b95e7d4" />
                  </svg>
                </span>
              </button>
              <button
                className="opt"
                type="button"
                role="radio"
                aria-checked="true"
                style={{ minHeight: "56px" }}
              >
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#g4b74248cab" />
                </svg>
                <span className="grow">
                  <span className="str">음성</span>{" "}
                  <span className="sm mut" style={{ marginLeft: "8px" }}>
                    들어가 있는 동안 통역이 켜집니다.
                  </span>
                </span>
                <span className="ck rd">
                  <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                    <use href="/artwork.svg#g614b95e7d4" />
                  </svg>
                </span>
              </button>
              <button
                className="opt"
                type="button"
                role="radio"
                aria-checked="false"
                style={{ minHeight: "56px" }}
              >
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#ge3e0458a8d" />
                </svg>
                <span className="grow">
                  <span className="str">포럼</span>{" "}
                  <span className="sm mut" style={{ marginLeft: "8px" }}>
                    글마다 답글을 따로 모읍니다.
                  </span>
                </span>
                <span className="ck rd on">
                  <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                    <use href="/artwork.svg#g614b95e7d4" />
                  </svg>
                </span>
              </button>
              <button
                className="opt"
                type="button"
                role="radio"
                aria-checked="false"
                style={{ minHeight: "56px" }}
              >
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#gefb3c4897a" />
                </svg>
                <span className="grow">
                  <span className="str">스테이지</span>{" "}
                  <span className="sm mut" style={{ marginLeft: "8px" }}>
                    정해진 사람만 말하고 나머지는 듣습니다.
                  </span>
                </span>
                <span className="ck rd">
                  <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                    <use href="/artwork.svg#g614b95e7d4" />
                  </svg>
                </span>
              </button>
              <button
                className="opt"
                type="button"
                role="radio"
                aria-checked="false"
                style={{ minHeight: "56px" }}
              >
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#g515dd9799d" />
                </svg>
                <span className="grow">
                  <span className="str">공지</span>{" "}
                  <span className="sm mut" style={{ marginLeft: "8px" }}>
                    운영진만 글을 씁니다.
                  </span>
                </span>
                <span className="ck rd">
                  <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                    <use href="/artwork.svg#g614b95e7d4" />
                  </svg>
                </span>
              </button>
            </div>
            <div className="fld">
              <span className="lb">채널 이름</span>
              <div className="inp foc">
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#ge3e0458a8d" />
                </svg>
                <input
                  name="channel-name"
                  aria-label="채널 이름"
                  placeholder="예: 스쿼드 3"
                  maxLength={24}
                />
              </div>
            </div>
            <div className="set" style={{ minHeight: "0px" }}>
              <div className="grow">
                <p>비공개 채널</p>
                <p className="mut sm">고른 멤버와 역할만 볼 수 있습니다.</p>
              </div>
              <button
                className="sw"
                type="button"
                role="switch"
                aria-checked="false"
                aria-label="비공개 채널"
              />
            </div>
          </div>
          <footer className="dlg-f">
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
              data-go="channel-settings"
            >
              채널 만들기
            </button>
          </footer>
        </section>
      </div>
    </>
  );
}
