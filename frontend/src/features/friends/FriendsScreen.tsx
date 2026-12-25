import { Agent } from "../agent/Agent";
import { FriendsRegion, PartyRegion } from "../../shared/layouts";
export function FriendsScreen() {
  return (
    <>
      <div
        className="gd"
        style={{
          gridTemplateColumns: "272px minmax(0px, 1fr)",
          gridTemplateRows: "minmax(0px, 1fr)",
          gridTemplateAreas: '"s m"',
        }}
      >
        <PartyRegion />
        <FriendsRegion />
      </div>
      <Agent />
    </>
  );
}
