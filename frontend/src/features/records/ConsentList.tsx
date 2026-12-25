import { useRoomPeople, useDemo, type ParticipantId } from "../../app/store";
import { Avatar } from "../../shared/Avatar";
import { useScreen } from "../../app/navigation";
export function ConsentList() {
  const people = useRoomPeople();
  const { approvals, recordMembers } = useDemo();
  const id = useScreen();
  // 화면 목록에서 예시 상태로 바로 진입할 때에만 시안의 참여자를 표시한다.
  const preview: ParticipantId[] =
    id === "rec-join" ? ["alex", "haru", "me"] : ["alex", "me"];
  const members = recordMembers.length ? recordMembers : preview;
  const agreed = recordMembers.length
    ? approvals
    : preview.filter((p) =>
        id === "rec-me"
          ? p === "alex"
          : id === "rec-alex"
            ? p === "me"
            : id === "rec-join"
              ? p !== "haru"
              : id === "rec-live" || id === "rec-sample",
      );
  return (
    <div className="pp-stack" aria-label="참여자 동의">
      <b>
        참여자 동의 · {agreed.length}/{members.length}
      </b>
      {members.map((p) => (
        <div key={p} className="pp-row">
          <Avatar id={p} size={32} />
          <b>
            {people[p][0]}
            {p === "me" ? " (나)" : ""}
          </b>
          {agreed.includes(p) ? (
            <>
              <span className="grow">동의함</span>
              <button className="btn qui" data-pp={"withdraw:" + p}>
                동의 철회
              </button>
            </>
          ) : (
            <>
              <button className="btn qui" data-pp={"deny:" + p}>
                거절
              </button>
              <button className="btn pri" data-pp={"agree:" + p}>
                동의
              </button>
            </>
          )}
        </div>
      ))}
      <p className="pp-note">시연용 · 각 참여자의 응답을 선택할 수 있어요.</p>
    </div>
  );
}
