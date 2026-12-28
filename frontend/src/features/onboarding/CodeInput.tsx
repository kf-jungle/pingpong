import { useLayoutEffect } from "react";
import { cancelInvitePreview, checkInvite } from "./invitation";
import { update, useDemo } from "../../app/store";
import { useGo } from "../../app/navigation";
export function CodeInput({
  locked,
  placeholder = "_ _ _ - _ _ _",
  invalid = false,
}: {
  locked: boolean;
  placeholder?: string;
  invalid?: boolean;
}) {
  const code = useDemo((s) => s.code);
  const go = useGo();
  useLayoutEffect(() => cancelInvitePreview, []);
  const value = code || (locked ? "7K2M9Q" : "");
  const formatted =
    !value.startsWith("/i/") && value.length > 3 && value.length <= 6
      ? value.slice(0, 3) + "-" + value.slice(3)
      : value;
  return (
    <input
      aria-label="초대 코드"
      data-code=""
      type="text"
      readOnly={locked}
      autoComplete="off"
      placeholder={placeholder}
      value={formatted}
      onChange={(e) => {
        cancelInvitePreview();
        const value = e.target.value.trim();
        if (value.endsWith("/demo-party-invite")) {
          update({ code: "demo-party-invite" });
          return;
        }
        const link = value.match(/\/i\/([a-zA-Z0-9_-]+)(?:[?#].*)?$/);
        const raw = value.split("/").pop()?.replace(/[-\s]/g, "") ?? "";
        update({
          code: link ? "/i/" + link[1] : raw.toUpperCase(),
        });
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" && !locked && code) void checkInvite(go);
      }}
      aria-invalid={invalid}
      aria-describedby={invalid ? "invite-error" : undefined}
    />
  );
}
