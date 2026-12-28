// 한글 자모와 이모지 조합도 화면에 보이는 한 글자를 단위로 삼는다.
const graphemes =
  typeof Intl.Segmenter === "function"
    ? new Intl.Segmenter(undefined, { granularity: "grapheme" })
    : null;

export function RoomAvatar({
  nickname,
  standalone = false,
}: {
  nickname: string;
  standalone?: boolean;
}) {
  const name = nickname.trim();
  const initial =
    graphemes?.segment(name).containing(0)?.segment ?? Array.from(name)[0];
  return (
    <span
      className="av cr-avatar"
      title={nickname}
      role={standalone ? "img" : undefined}
      aria-label={standalone ? nickname : undefined}
      aria-hidden={!standalone}
    >
      {initial}
    </span>
  );
}
