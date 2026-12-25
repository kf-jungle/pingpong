import { Agent } from "../agent/Agent";
import { AgentRegion, AgentRegion2 } from "../../shared/layouts";
export function SetAgentScreen() {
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
        <AgentRegion />
        <AgentRegion2 />
      </div>
      <Agent />
    </>
  );
}
