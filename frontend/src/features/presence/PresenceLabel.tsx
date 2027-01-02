import { knownStatus, statuses } from "./presence";
import "./presence.css";

export function PresenceLabel({ status }: { status?: string }) {
  const known = knownStatus(status);
  return (
    known && (
      <span className="presence">
        <i className={"presence-dot presence-" + known} aria-hidden="true" />
        {statuses[known]}
      </span>
    )
  );
}
