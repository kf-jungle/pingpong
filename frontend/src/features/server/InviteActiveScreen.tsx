import { ServerDialog, ServerLayout2 } from "../../shared/layouts";
export function InviteActiveScreen() {
  return (
    <>
      <ServerLayout2 />
      <div className="scrim dv-mid">
        <ServerDialog />
      </div>
    </>
  );
}
