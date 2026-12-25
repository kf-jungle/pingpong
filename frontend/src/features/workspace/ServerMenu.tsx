export function ServerMenu() {
  return (
    <>
      <div className="sy-menu t-r">
        <button type="button" className="sy-item" data-go="home">
          <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
            <use href="/artwork.svg#g9ff3f65f70" />
          </svg>
          홈 · 파티 찾기
        </button>
        <button type="button" className="sy-item" data-go="mention">
          <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
            <use href="/artwork.svg#ge9b45222a1" />
          </svg>
          받은 알림
        </button>
        <hr />
        <button
          type="button"
          className="sy-item"
          data-server="0"
          data-tab="board"
          data-go="channel-text"
        >
          <svg className="em" viewBox="0 0 40 40" aria-hidden="true">
            <use href="/artwork.svg#g5216a89c75" />
          </svg>
          <span className="t">배틀그라운드</span>
          <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
            <use href="/artwork.svg#g614b95e7d4" />
          </svg>
        </button>
        <button
          type="button"
          className="sy-item"
          data-server="1"
          data-tab="board"
          data-go="channel-text"
        >
          <svg className="em" viewBox="0 0 40 40" aria-hidden="true">
            <use href="/artwork.svg#geaf987d837" />
          </svg>
          <span className="t">오버워치 2</span>
        </button>
        <button
          type="button"
          className="sy-item"
          data-server="2"
          data-tab="board"
          data-go="channel-text"
        >
          <svg className="em" viewBox="0 0 40 40" aria-hidden="true">
            <use href="/artwork.svg#g84c68bf0c0" />
          </svg>
          <span className="t">발로란트</span>
        </button>
        <button
          type="button"
          className="sy-item"
          data-server="3"
          data-tab="board"
          data-go="channel-text"
        >
          <svg className="em" viewBox="0 0 40 40" aria-hidden="true">
            <use href="/artwork.svg#gc37b9970f6" />
          </svg>
          <span className="t">리그 오브 레전드</span>
        </button>
        <button
          type="button"
          className="sy-item"
          data-server="4"
          data-tab="board"
          data-go="channel-text"
        >
          <svg className="em" viewBox="0 0 40 40" aria-hidden="true">
            <use href="/artwork.svg#geaf987d837" />
          </svg>
          <span className="t">로스트아크</span>
        </button>
        <button
          type="button"
          className="sy-item"
          data-server="5"
          data-tab="board"
          data-go="channel-text"
        >
          <svg className="em" viewBox="0 0 40 40" aria-hidden="true">
            <use href="/artwork.svg#g01faa9503e" />
          </svg>
          <span className="t">마인크래프트</span>
        </button>
        <button
          type="button"
          className="sy-item"
          data-server="6"
          data-tab="board"
          data-go="channel-text"
        >
          <svg className="em" viewBox="0 0 40 40" aria-hidden="true">
            <use href="/artwork.svg#g5216a89c75" />
          </svg>
          <span className="t">새벽 배그단</span>
          <small>관리자</small>
        </button>
        <button
          type="button"
          className="sy-item"
          data-server="7"
          data-tab="board"
          data-go="channel-text"
        >
          <svg className="em" viewBox="0 0 40 40" aria-hidden="true">
            <use href="/artwork.svg#g84c68bf0c0" />
          </svg>
          <span className="t">어센트 연구소</span>
          <small>3</small>
        </button>
        <button
          type="button"
          className="sy-item"
          data-server="8"
          data-tab="board"
          data-go="channel-text"
        >
          <svg className="em" viewBox="0 0 40 40" aria-hidden="true">
            <use href="/artwork.svg#g01faa9503e" />
          </svg>
          <span className="t">Night Owls</span>
        </button>
        <button
          type="button"
          className="sy-item"
          data-server="9"
          data-tab="board"
          data-go="channel-text"
        >
          <svg className="em" viewBox="0 0 40 40" aria-hidden="true">
            <use href="/artwork.svg#geaf987d837" />
          </svg>
          <span className="t">주말 원정대</span>
        </button>
        <button
          type="button"
          className="sy-item"
          data-server="10"
          data-tab="board"
          data-go="channel-text"
        >
          <svg className="em" viewBox="0 0 40 40" aria-hidden="true">
            <use href="/artwork.svg#gc37b9970f6" />
          </svg>
          <span className="t">开黑小队</span>
        </button>
        <hr />
        <button type="button" className="sy-item" data-go="server-options">
          <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
            <use href="/artwork.svg#g1fe29a4cd7" />
          </svg>
          서버 설정 및 규칙
        </button>
        <button type="button" className="sy-item" data-go="server-invites">
          <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
            <use href="/artwork.svg#geaa34c8adf" />
          </svg>
          서버에 초대
        </button>
        <hr />
        <button type="button" className="sy-item" data-go="server-create">
          <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
            <use href="/artwork.svg#gf1600a2ef8" />
          </svg>
          서버 만들기
        </button>
        <button type="button" className="sy-item" data-go="explore">
          <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
            <use href="/artwork.svg#g39194eed8c" />
          </svg>
          게임별 서버 찾기
        </button>
      </div>
    </>
  );
}
