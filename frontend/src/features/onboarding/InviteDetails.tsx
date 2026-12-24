import { useDemo } from "../../app/store";
export function InviteDetails() {
  const { rooms, code, preview, server } = useDemo();
  const room = rooms.find((r) => r.id === preview);
  if ((code === "012345" || code === "demo-party-invite") && room)
    return (
      <>
        <h1>{room.title}</h1>
        <p className="mut">
          {room.name} · {room.members.length}/{room.capacity}명
        </p>
        <p className="mut">서버에 가입하지 않고 이 파티로 입장해요.</p>
      </>
    );
  return (
    <>
      <h1>{server} 서버</h1>
      <p className="mut">서버에 들어가서 함께할 파티를 고르세요.</p>
    </>
  );
}
