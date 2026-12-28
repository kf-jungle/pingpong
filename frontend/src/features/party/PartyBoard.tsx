import { Ellipsis } from "lucide-react";
import { useState } from "react";
import { useGo, useScreen } from "../../app/navigation";
import {
  move,
  useRoomPeople,
  recruiting,
  serverRooms,
  update,
  useDemo,
  type Room,
} from "../../app/store";
import { Avatar } from "../../shared/Avatar";

function Party({ room: r }: { room: Room }) {
  const go = useGo(),
    screen = useScreen();
  const [show, setShow] = useState(screen === "post-original");
  return (
    <article className="server-party" data-listing={r.id}>
      <div className="party-description">
        <div>
          <h3>{r.title}</h3>
          <small>
            {r.name}
            {r.temporary && " · 임시"}
          </small>
        </div>
        <p>{r.details}</p>
        {r.original && (
          <div className="pp-post">
            <button
              className="pp-link"
              aria-expanded={show}
              onClick={() => setShow(!show)}
            >
              원문
            </button>
            {show && <p>{r.original}</p>}
          </div>
        )}
      </div>
      <div className="party-members">
        {r.members.map((id) => (
          <Avatar id={id} key={id} size={32} />
        ))}
        <span>
          {r.members.length}/{r.capacity}
        </span>
      </div>
      <div className="party-options">
        <button
          className="btn qui"
          data-go="channel-voice"
          onClick={() => update({ preview: r.id })}
        >
          방 보기
        </button>
        <button className="btn join-voice" onClick={() => go(move(r.id))}>
          바로 합류
        </button>
        <button className="sy-icon" data-quick="" aria-label="모집 글 더보기">
          <Ellipsis className="ic" />
        </button>
      </div>
    </article>
  );
}
function Warning() {
  const room = useDemo((s) => s.rooms.find((r) => r.id === s.current));
  return room ? (
    <p className="change-room-note">
      들어가면 지금 통화({room.name})에서 나갑니다
    </p>
  ) : null;
}
export function PartyBoard() {
  const rooms = serverRooms(useDemo());
  const teams = rooms.filter(recruiting);
  return (
    <div className="sy-board-body">
      <h2>
        <span>{teams.length}팀 모집 중</span>
      </h2>
      {teams.length > 0 ? (
        <Warning />
      ) : (
        <p className="empty-call">현재 모집 중인 파티가 없어요.</p>
      )}
      <div className="server-parties">
        {teams.map((r) => (
          <Party room={r} key={r.id} />
        ))}
      </div>
    </div>
  );
}
export function JoinPreview() {
  const people = useRoomPeople();
  const room = useDemo((s) => s.rooms.find((r) => r.id === s.preview)),
    go = useGo();
  if (!room)
    return (
      <div className="pre">
        모집이 종료됐어요.
        <button className="btn" data-go="party-board">
          파티 모집
        </button>
      </div>
    );
  return (
    <div className="pre">
      <div>
        <h2>
          {room.name} · 빈자리 {room.capacity - room.members.length}
        </h2>
        <p className="mut">{room.details || "먼저 대화를 시작해 보세요."}</p>
      </div>
      <div className="pre-p">
        <ul className="x-tiles row">
          {room.members.map((id) => (
            <li key={id}>
              <Avatar id={id} size={48} />
              <b>{people[id][0]}</b>
              <small>{people[id][1]}</small>
            </li>
          ))}
        </ul>
      </div>
      <div className="rw">
        <button className="btn pri big" onClick={() => go(move(room.id))}>
          음성방 입장
        </button>
      </div>
      <Warning />
    </div>
  );
}
export function PreviewHeader() {
  const { rooms, server, preview } = useDemo(),
    room = rooms.find((r) => r.id === preview);
  return (
    <header className="ph sy-page-head">
      <button
        className="sy-icon sy-open"
        data-ui="fold"
        aria-label="사이드바 열기"
      >
        ☰
      </button>
      <div className="ph-t">
        <h1>{room?.name}</h1>
        <span className="mut t">
          정원 {room?.capacity}명, {server}
        </span>
      </div>
      <div className="ph-x">
        <button className="btn" data-go="channel-settings">
          채널 설정
        </button>
      </div>
    </header>
  );
}
