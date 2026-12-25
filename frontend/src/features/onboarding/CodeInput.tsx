import { checkInvite } from "./invitation";
import { update, useDemo } from "../../app/store";
import { useScreen, useGo } from "../../app/navigation";
export function CodeInput({ locked }: { locked: boolean }) {
  const code = useDemo((s) => s.code);
  const go = useGo(),
    screen = useScreen();
  const value = code || (locked ? "7K2M9Q" : "");
  const formatted =
    value === "demo-party-invite"
      ? "012-345"
      : value.length > 3
        ? value.slice(0, 3) + "-" + value.slice(3)
        : value;
  return (
    <input
      aria-label="초대 코드"
      data-code=""
      type="text"
      readOnly={locked}
      autoComplete="off"
      placeholder="_ _ _ - _ _ _"
      value={formatted}
      onChange={(e) => {
        if (e.target.value.endsWith("/demo-party-invite")) {
          update({ code: "demo-party-invite" });
          return;
        }
        const raw =
          e.target.value
            .split("/")
            .pop()
            ?.toUpperCase()
            .replace(/[^0-9A-Z]/g, "")
            .slice(0, 6) ?? "";
        update({ code: raw });
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" && !locked && code) void checkInvite(go);
      }}
      aria-invalid={screen === "code-error"}
    />
  );
}
