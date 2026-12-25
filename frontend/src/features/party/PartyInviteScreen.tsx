import { useDemo } from "../../app/store";
import { PartyDialogLayout, InviteMemberList } from "../../shared/layouts";
export function PartyInviteScreen() {
  const server = useDemo((s) => s.server);
  return (
    <>
      <PartyDialogLayout />
      <div className="scrim dv-mid">
        <section
          className="dlg t-r w6"
          role="dialog"
          aria-label="서버에 초대하기"
        >
          <header className="dlg-h">
            <div className="grow">
              <h2>서버에 초대하기</h2>
              <p className="mut">
                {server} 서버에 입장한 뒤 원하는 파티를 선택할 수 있어요.
              </p>
            </div>
            <button
              className="ib"
              type="button"
              aria-label="닫기"
              data-return=""
              data-go="channel-text"
              data-tab="board"
            >
              <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                <use href="/artwork.svg#ga233ce88ca" />
              </svg>
            </button>
          </header>
          <div className="dlg-b">
            <InviteMemberList />
            <div className="fld">
              <span className="lb">받을 사람이 쓰는 언어</span>
              <div className="seg">
                <button type="button" className="on" aria-pressed="true">
                  한국어
                </button>
                <button type="button" className="" aria-pressed="false">
                  English
                </button>
                <button type="button" className="" aria-pressed="false">
                  <span lang="ja">日本語</span>
                </button>
                <button type="button" className="" aria-pressed="false">
                  <span lang="zh">中文</span>
                </button>
              </div>
            </div>
            <div className="qt" lang="ko" data-invite="0">
              {server} 서버에 초대합니다! pingpong.example/s/7K2-M9Q 서버 안에서
              함께할 파티를 골라 보세요.
            </div>
            <button
              className="btn pri big blk"
              type="button"
              data-copy={
                server +
                " 서버에 초대합니다! pingpong.example/s/7K2-M9Q 서버 안에서 함께할 파티를 골라 보세요."
              }
            >
              <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                <use href="/artwork.svg#g12a9dc8c10" />
              </svg>
              초대 문구 복사
            </button>
            <div className="two ivc">
              <div className="fld">
                <span className="lb">서버 초대 링크</span>
                <div className="inp">
                  <button
                    type="button"
                    className="t pa-link"
                    data-visit=""
                    title="pingpong.example/s/7K2-M9Q"
                  >
                    pingpong.example/s/7K2-M9Q
                  </button>
                  <button
                    className="btn"
                    type="button"
                    data-copy="pingpong.example/s/7K2-M9Q"
                  >
                    <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                      <use href="/artwork.svg#g84bed30459" />
                    </svg>
                    링크 복사
                  </button>
                </div>
              </div>
              <div className="fld">
                <span className="lb">초대 코드</span>
                <div className="inp">
                  <span className="grow t">
                    <span className="num">7K2-M9Q</span>
                  </span>
                </div>
              </div>
            </div>
            <p className="mut sy-codehint">
              서버 코드는 O, 0, I, i를 제외해요. 숫자 파티 코드는 0으로 시작할
              수 있어요.
            </p>
            <p className="pp-note">
              초대 기간과 코드는 방장 또는 서버 관리자가 변경할 수 있어요.
            </p>
          </div>
          <footer className="dlg-f">
            <button
              type="button"
              className="btn"
              data-tab="board"
              data-go="channel-text"
            >
              서버로 이동
            </button>
          </footer>
        </section>
      </div>
    </>
  );
}
