import { useDisplay } from "./display/language";
import type { CSSProperties } from "react";
import type { ParticipantId } from "../app/store";
import { avatars } from "../app/fixtures";
export function Avatar({
  id,
  size = 24,
}: {
  id: ParticipantId;
  size?: number;
}) {
  const a = avatars[id];
  return (
    <span className={"av a" + size}>
      <i style={{ "--h": a.color } as CSSProperties}>
        <svg viewBox="0 0 40 40" aria-hidden>
          <use href={"/artwork.svg#" + a.icon} />
        </svg>
      </i>
    </span>
  );
}
export function Wave() {
  const { t } = useDisplay();
  return (
    <span className="sy-wave" aria-label={t("말하는 중")}>
      <i />
      <i />
      <i />
      <i />
      <i />
    </span>
  );
}
