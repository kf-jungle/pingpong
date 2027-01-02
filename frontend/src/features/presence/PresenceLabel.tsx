import { useDisplay } from "../../shared/display/language";
import { knownStatus, statuses } from "./presence";
import "./presence.css";

export function PresenceLabel({ status }: { status?: string }) {
  const { t } = useDisplay();
  const known = knownStatus(status);
  return (
    known && (
      <span className="presence">
        <i className={"presence-dot presence-" + known} aria-hidden="true" />
        {t(statuses[known])}
      </span>
    )
  );
}
