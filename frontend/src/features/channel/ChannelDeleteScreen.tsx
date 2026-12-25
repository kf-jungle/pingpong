import { ChannelLayout } from "../../shared/layouts";
export function ChannelDeleteScreen() {
  return (
    <>
      <ChannelLayout />
      <div className="scrim dv-mid">
        <section
          className="dlg t-r"
          role="dialog"
          aria-label="일반 채널을 지울까요?"
        >
          <header className="dlg-h">
            <div className="grow">
              <h2>일반 채널을 지울까요?</h2>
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
            <ul className="col" style={{ rowGap: "8px", columnGap: "8px" }}>
              <li className="row">
                메시지 1,284개와 파일 96개가 함께 지워집니다.
              </li>
              <li className="row">
                이 채널의 초대 링크 2개가 바로 만료됩니다.
              </li>
            </ul>
            <p className="dg">되돌릴 수 없습니다.</p>
            <div className="fld">
              <span className="lb">확인을 위해 채널 이름을 입력하세요</span>
              <div className="inp foc">
                <span className="grow t">일반</span>
              </div>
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
            <button className="btn dan" type="button" data-go="channel-text">
              채널 삭제
            </button>
          </footer>
        </section>
      </div>
    </>
  );
}
