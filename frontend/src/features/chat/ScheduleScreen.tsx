import { useState } from "react";
import { ChatLayout } from "../../shared/layouts";
export function ScheduleScreen() {
  return (
    <>
      <ChatLayout />
      <ScheduleDialog />
    </>
  );
}
export function ScheduleDialog({ draft }: { draft?: string }) {
  const slots = ["오늘 21:00", "내일 20:30", "토요일 20:00"];
  const [slot, setSlot] = useState(slots[1]);
  return (
    <div className="scrim dv-mid">
      <section className="dlg t-r" role="dialog" aria-label="언제 보낼까요?">
        <header className="dlg-h">
          <div className="grow">
            <h2>언제 보낼까요?</h2>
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
          <div className="qt">
            {draft === undefined
              ? "내일도 9시에 로비에서 모여요. 늦으면 여기에 남겨 주세요"
              : draft || "메시지를 먼저 작성해 주세요."}
          </div>
          <div className="fld">
            <span className="lb">자주 쓰는 시각</span>
            <div className="seg">
              {slots.map((time) => (
                <button
                  key={time}
                  type="button"
                  className={time === slot ? "on" : ""}
                  aria-pressed={time === slot}
                  onClick={(e) => {
                    e.stopPropagation();
                    setSlot(time);
                  }}
                >
                  {time}
                </button>
              ))}{" "}
            </div>
          </div>
          <div className="two">
            <div className="fld">
              <span className="lb">날짜</span>
              <div className="inp">
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#g09ad41c986" />
                </svg>
                <span className="grow t">{slot.split(" ")[0]}</span>
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#ge28539fde2" />
                </svg>
              </div>
            </div>
            <div className="fld">
              <span className="lb">시각</span>
              <div className="inp">
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#g333ab5ea7f" />
                </svg>
                <span className="grow t">{slot.split(" ")[1]}</span>
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#ge28539fde2" />
                </svg>
              </div>
            </div>
          </div>
          <p className="mut">
            서울 시각입니다. 보내기 전까지 입력칸 위에 남아 있어 고치거나 취소할
            수 있습니다.
          </p>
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
            disabled={draft !== undefined && !draft.trim()}
            type="button"
            data-return=""
            data-go="channel-text"
          >
            {slot}에 보내기
          </button>
        </footer>
      </section>
    </div>
  );
}
