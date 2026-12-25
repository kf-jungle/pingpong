import { Agent } from "../agent/Agent";
import { ServerRegion, ServerRegion2 } from "../../shared/layouts";
export function OptionsAdminScreen() {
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
        <ServerRegion />
        <ServerRegion2 />
      </div>
      <Agent />
    </>
  );
}
