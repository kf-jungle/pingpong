import { Link } from "react-router";
import { useGo } from "../../app/navigation";
import { serverRooms, useDemo, activeGame } from "../../app/store";
import { PartyDialogLayout } from "../../shared/layouts";
export function PartyConfirmScreen() {
  const title = useGo().command?.split("방 만들기")[1]?.trim();
  const state = useDemo();
  const candidates = serverRooms(state).filter(
    (r) => !r.stage && !r.temporary && !r.listed,
  );

  return (
    <>
      <PartyDialogLayout />
      <div className="scrim dv-mid">
        <section className="dlg t-r" role="dialog" aria-label="파티 만들기">
          <header className="dlg-h">
            <div className="grow">
              <h2>파티 만들기</h2>
              <div className="room-links">
                <Link to="/rooms/new" state={{ guest: true }}>
                  게스트로 방 만들기
                </Link>
              </div>
              <p className="mut">{state.server} 서버</p>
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
            <form id="party-form" className="pa-fields">
              <label>
                파티 이름
                <input
                  className="rev-input"
                  name="room"
                  maxLength={26.0}
                  placeholder="예: 가볍게 한 판"
                  defaultValue={title || "가볍게 듀오"}
                />
              </label>
              <label>
                모집 설명
                <textarea
                  className="rev-input"
                  rows={2.0}
                  name="details"
                  maxLength={180.0}
                  placeholder="플레이 방식이나 원하는 팀원을 알려 주세요."
                  defaultValue=""
                />
              </label>
              <div className="two">
                <label>
                  모집 인원
                  <select
                    className="rev-input"
                    name="capacity"
                    defaultValue="2"
                  >
                    <option value="2">2</option>
                    <option value="3">3</option>
                    <option value="4">4</option>
                    <option value="5">5</option>
                    <option value="6">6</option>
                    <option value="7">7</option>
                    <option value="8">8</option>
                    <option value="9">9</option>
                    <option value="10">10</option>
                  </select>
                </label>
                <label>
                  참여 범위
                  <select
                    className="rev-input"
                    name="access"
                    defaultValue="서버 멤버 누구나"
                  >
                    <option value="서버 멤버 누구나">서버 멤버 누구나</option>
                    <option value="친구만">친구만</option>
                    <option value="초대받은 사람만">초대받은 사람만</option>
                  </select>
                </label>
              </div>
              <div className="pa-voice" role="group" aria-label="음성방">
                <b>음성방</b>
                <label>
                  <input
                    type="radio"
                    name="room-type"
                    defaultValue="temp"
                    defaultChecked
                  />
                  임시 음성방 만들기
                </label>
                <small>모두 나가면 음성방과 임시 기록이 사라져요.</small>
                <label>
                  <input
                    type="radio"
                    name="room-type"
                    defaultValue="existing"
                    disabled={!candidates.length}
                  />
                  기존 음성방 사용
                </label>
                <select
                  className="rev-input"
                  aria-label="기존 음성방 선택"
                  name="existing"
                  disabled
                  defaultValue={
                    candidates.find((r) => r.id === 6)?.id ?? candidates[0]?.id
                  }
                >
                  {candidates.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} · {r.members.length}명 참여 중
                    </option>
                  ))}
                </select>
              </div>
              <label className="pa-check">
                <input
                  name="listing"
                  type="checkbox"
                  defaultChecked
                  defaultValue="on"
                />
                파티 모집에 표시하기
              </label>
              <div className="rev-ai">
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#gaf9882b168" />
                </svg>
                <div>
                  <b>{activeGame(state)} 게임 모드</b>
                  <p className="mut">
                    AI 통역이 게임 용어를 자동으로 반영해요.
                  </p>
                </div>
              </div>
              <div className="pa-warn" />
              <p className="sy-feedback" role="alert" />
            </form>
          </div>
          <footer className="dlg-f">
            <button
              type="button"
              className="btn qui"
              data-return=""
              data-go="channel-text"
              data-tab="board"
            >
              취소
            </button>
            <button className="btn pri" type="button" data-go="party-invite">
              파티 만들기
            </button>
          </footer>
        </section>
      </div>
    </>
  );
}
