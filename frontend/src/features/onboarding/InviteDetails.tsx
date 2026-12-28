import { useDemo } from "../../app/store";
export function InviteDetails() {
  const server = useDemo((s) => s.server);
  return (
    <>
      <h1>{server} 서버</h1>
      <p className="mut">서버에 들어가서 함께할 파티를 고르세요.</p>
    </>
  );
}
