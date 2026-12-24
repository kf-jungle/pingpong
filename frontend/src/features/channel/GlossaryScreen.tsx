import { Agent } from "../agent/Agent";
import { ChannelRegion, ChannelRegion2 } from "../../shared/layouts";
export function GlossaryScreen() {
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
        <ChannelRegion2 />
        <ChannelRegion />
      </div>
      <Agent />
    </>
  );
}
