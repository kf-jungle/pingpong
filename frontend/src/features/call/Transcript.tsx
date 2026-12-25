import { Flag, Languages } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { lines } from "../../app/fixtures";
import {
  useRoomPeople,
  useDemo,
  update,
  type ParticipantId,
} from "../../app/store";
import { Avatar } from "../../shared/Avatar";
import { useScreen } from "../../app/navigation";

export function Transcript() {
  const people = useRoomPeople();
  const { current, requested, fixed } = useDemo();
  const [open, setOpen] = useState("");
  const ref = useRef<HTMLOListElement>(null);
  const screen = useScreen();
  useLayoutEffect(() => {
    const el = ref.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [screen, current]);
  return (
    <ol className="sy-log" ref={ref}>
      {current !== 4 ? (
        <li className="empty-call">대화를 시작하면 여기에 통역이 표시돼요.</li>
      ) : (
        lines.map(({ time, participantId, text, source }) => {
          const id = participantId as ParticipantId,
            me = id === "me",
            flagged = time === "21:04:04",
            sent = requested.includes(time);
          return (
            <li
              key={time}
              className={
                "sy-line rev-message" + (open === time ? " reveal" : "")
              }
              data-sender={id}
              data-time={time}
            >
              <button
                className="rev-face"
                data-person={id}
                data-go={me ? "status-menu" : "call-member"}
                aria-label={people[id][0] + " 설정"}
              >
                <Avatar id={id} size={40} />
              </button>
              <div className="sy-words">
                <div className="rev-by">
                  <b>
                    {people[id][0]}
                    {me && " (나)"}
                  </b>
                  <time>{time.slice(0, 5)}</time>
                  {source && (
                    <button
                      className="rev-original"
                      aria-expanded={open === time}
                      onClick={() => setOpen(open === time ? "" : time)}
                    >
                      <Languages className="ic" />
                      <span>원문</span>
                    </button>
                  )}
                  {flagged && (
                    <button className="pa-flag" data-meaning={time}>
                      <Flag className="ic" />
                      {fixed ? "교정됨" : "확인 요청"}
                    </button>
                  )}
                </div>
                <span className="rev-main">{text}</span>
                {source && (
                  <span className="ox rev-source" lang="en">
                    {source}
                  </span>
                )}
                {sent && (
                  <span className="pa-sent" role="status">
                    확인 요청을 보냈어요
                  </span>
                )}
              </div>
              {me ? (
                <button className="rev-fix" data-meaning={time}>
                  전달된 뜻 보기
                </button>
              ) : (
                <button
                  className="rev-fix"
                  disabled={sent}
                  onClick={() => update({ requested: [...requested, time] })}
                >
                  <Flag className="ic" />
                  {sent ? "요청 완료" : "이상해요"}
                </button>
              )}
            </li>
          );
        })
      )}
    </ol>
  );
}
