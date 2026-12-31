import { useState } from "react";
import type { RoomSession } from "./roomApi";
import { RoomDialog } from "./RoomDialog";
import { removeRoomParticipant, useRoomSession } from "./roomSession";

export function RoomParticipants({
  session,
  close,
}: {
  session: RoomSession;
  close: () => void;
}) {
  const { participants, removing, issuingCode, leaving, syncErrorCode } =
    useRoomSession();
  const [selected, select] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const target = selected && participants[selected];
  const disabled = removing || issuingCode || leaving || !!syncErrorCode;
  // 통화에 연결하지 않은 사람도 포함한다. 같은 이름이나 재사용된 자리 번호로 대상을 바꾸지 않는다.
  const members = Object.values(participants)
    .filter((person) => person.participantId !== session.participantId)
    .sort((a, b) => a.number - b.number);

  if (target)
    return (
      <RoomDialog title="방에서 내보낼까요?" close={close}>
        <p>
          <strong>
            {target.number}번 · {target.nickname}
          </strong>
          님의 통화가 종료돼요.
        </p>
        <p>
          <strong>회원</strong>을 내보내면 방이 끝날 때까지 같은 계정으로는 다시
          들어올 수 없어요. 다만 로그아웃 후에는 기존 초대 링크나 6자리 코드를
          사용해 게스트로 다시 들어올 수 있어요.
        </p>
        <p>
          <strong>게스트</strong>를 내보내면 기존 초대 링크와 이미 발급한 6자리
          코드가 모두 바뀌어요.
        </p>
        <footer className="cr-actions">
          <button
            type="button"
            onClick={() => select(null)}
            disabled={removing}
          >
            취소
          </button>
          <button
            type="button"
            className="cr-destructive"
            disabled={disabled}
            onClick={async () => {
              setError(
                await removeRoomParticipant(session, target.participantId),
              );
              select(null);
            }}
          >
            {removing ? "내보내는 중…" : "내보내기"}
          </button>
        </footer>
      </RoomDialog>
    );

  return (
    <RoomDialog title="참여자 관리" close={close}>
      {error && <p role="alert">{error}</p>}
      {syncErrorCode && (
        <p role="alert">
          최신 명단을 불러오지 못했어요. 창을 닫고 다시 연결해 주세요.
        </p>
      )}
      {!members.length && <p>다른 참여자가 없어요.</p>}
      {members.length > 0 && (
        <ul className="cr-manage-list" aria-label="방 참여자">
          {members.map((person) => (
            <li key={person.participantId}>
              <span>
                {person.number}번 · <b>{person.nickname}</b>
              </span>
              <button
                type="button"
                aria-label={person.nickname + " 내보내기"}
                aria-description={person.number + "번 참여자"}
                disabled={disabled}
                onClick={() => {
                  setError(null);
                  select(person.participantId);
                }}
              >
                내보내기
              </button>
            </li>
          ))}
        </ul>
      )}
    </RoomDialog>
  );
}
