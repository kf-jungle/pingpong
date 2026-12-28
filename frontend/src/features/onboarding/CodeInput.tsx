import { useLayoutEffect } from "react";
import { cancelInvitePreview, checkInvite } from "./invitation";
import { update, useDemo } from "../../app/store";
import { useGo } from "../../app/navigation";
import { normalizeInviteInput } from "../room/roomSchemas";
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
  const serverCode = useDemo((s) => s.inviteCode.replace("-", ""));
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
        // 개발 화면의 서버 초대 예시는 파티방과 달리 영문도 사용한다.
        const candidate = value.startsWith("pingpong.example/s/")
          ? value.slice(value.lastIndexOf("/") + 1)
          : value;
        const raw = candidate.replace(/[-\s]/g, "").toUpperCase();
        update({
          code:
            "7K2M9Q".startsWith(raw) || serverCode.startsWith(raw)
              ? raw
              : normalizeInviteInput(value, code),
        });
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" && !e.nativeEvent.isComposing && !locked && code)
          void checkInvite(go);
      }}
      aria-invalid={invalid}
      aria-describedby={invalid ? "invite-error" : undefined}
    />
  );
}
