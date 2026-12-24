import { Agent } from "../agent/Agent";
import { SettingsRegion, SettingsRegion3 } from "../../shared/layouts";
export function SetMyvoiceScreen() {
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
        <SettingsRegion />
        <SettingsRegion3 />
      </div>
      <Agent />
    </>
  );
}
