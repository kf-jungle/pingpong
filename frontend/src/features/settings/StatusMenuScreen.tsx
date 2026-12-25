import { Agent } from "../agent/Agent";
import { ChatLayout } from "../../shared/layouts";
export function StatusMenuScreen() {
  return (
    <>
      <ChatLayout />
      <Agent />
      <section
        className="corner-menu t-r"
        role="dialog"
        aria-label="내 상태 바꾸기"
      >
        <header>
          <b>내 상태</b>
          <button
            type="button"
            className="sy-icon"
            data-ui="close-status"
            aria-label="상태 메뉴 닫기"
            title="상태 메뉴 닫기"
          >
            <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
              <use href="/artwork.svg#ga233ce88ca" />
            </svg>
          </button>
        </header>
        <div role="menu" aria-label="활동 상태">
          <button
            type="button"
            className="mi"
            role="menuitemradio"
            data-presence="online"
            aria-checked="false"
          >
            <span className="st online" />
            <span className="grow">온라인</span>
          </button>
          <button
            type="button"
            className="mi"
            role="menuitemradio"
            data-presence="idle"
            aria-checked="false"
          >
            <span className="st idle" />
            <span className="grow">자리 비움</span>
          </button>
          <button
            type="button"
            className="mi"
            role="menuitemradio"
            data-presence="game"
            aria-checked="true"
          >
            <span className="st game" />
            <span className="grow">게임 중</span>
            <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
              <use href="/artwork.svg#g614b95e7d4" />
            </svg>
          </button>
          <button
            type="button"
            className="mi"
            role="menuitemradio"
            data-presence="dnd"
            aria-checked="false"
          >
            <span className="st dnd" />
            <span className="grow">방해 금지</span>
          </button>
          <button
            type="button"
            className="mi"
            role="menuitemradio"
            data-presence="off"
            aria-checked="false"
          >
            <span className="st off" />
            <span className="grow">오프라인으로 표시</span>
          </button>
        </div>
        <button type="button" className="mi corner-edit" data-go="set-profile">
          <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
            <use href="/artwork.svg#ga23a934b75" />
          </svg>
          프로필 고치기
        </button>
      </section>
    </>
  );
}
