import { SettingsRegion, SettingsRegion3 } from "../../shared/layouts";
import { useGo } from "../../app/navigation";
import { notify } from "../../app/store";
import { VoiceDeleteDialog } from "./VoiceDeleteDialog";

export function VoiceDeleteScreen() {
  const go = useGo();
  return (
    <>
      <div
        className="gd"
        style={{
          gridTemplateColumns: "272px minmax(0px, 1fr)",
          gridTemplateRows: "minmax(0px, 1fr)",
          gridTemplateAreas: '"s m"',
        }}
        inert
      >
        <SettingsRegion />
        <SettingsRegion3 />
      </div>
      <div className="pp-floater t-r" inert>
        <button
          type="button"
          className="pp-launch"
          data-pp="agent"
          aria-label="PingPong AI 열기"
          title="PingPong AI · F7"
          aria-haspopup="dialog"
          aria-expanded="false"
          aria-keyshortcuts="F7"
        >
          <svg
            className="pp-robot"
            viewBox="0 0 28 28"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <use href="/artwork.svg#ga4ac249f42" />
          </svg>
        </button>
      </div>
      <VoiceDeleteDialog
        removed={(message) => {
          if (message) notify(message);
          go("set-myvoice");
        }}
      />
    </>
  );
}
