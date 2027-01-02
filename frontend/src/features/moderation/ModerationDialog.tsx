import { useDisplay } from "../../shared/display/language";
import { useState } from "react";
import { RoomDialog } from "../room/RoomDialog";
import type { ModerationAction, ModerationRequest } from "./memberApi";

const labels = {
  timeout: "타임아웃",
  clear: "타임아웃 해제",
  kick: "내보내기",
  ban: "차단",
  unban: "차단 해제",
  leave: "서버 나가기",
};
const rejoin =
  "공개 서버는 다시 가입할 수 있고, 비공개 서버는 유효한 초대가 필요해요. 타임아웃은 재가입해도 만료될 때까지 유지돼요.";
const effects = {
  timeout:
    "선택한 기간 동안 메시지를 보내거나 반응과 고정을 변경할 수 없어요. 이미 타임아웃 중이면 지금부터 다시 계산해요.",
  clear: "기존 역할에서 허용한 범위 안에서 채팅을 다시 쓸 수 있어요.",
  kick: "서버에서 내보내요. 다시 가입하면 일반 멤버로 참여하게 돼요.",
  ban: "서버와 채팅 기록에 접근할 수 없고 초대를 받아도 재가입할 수 없어요. 타임아웃은 종료돼요.",
  unban:
    "차단을 해제하면 남아 있는 기존 역할에서 허용한 범위 안에서만 다시 접근할 수 있어요.",
  leave: "서버에서 나가면 역할이 삭제돼요.",
};
const durations = [
  ["10분", 600],
  ["1시간", 3600],
  ["하루", 86400],
  ["일주일", 604800],
] as const;

export type ModerationTarget = {
  userId: string;
  label: string;
  kind: "member" | "unban" | "leave";
  timeoutUntil?: string | null;
  bannedAt?: string;
};

export function ModerationDialog({
  target,
  serverName,
  busy,
  close,
  submit,
}: {
  target: ModerationTarget;
  serverName: string;
  busy: boolean;
  close: () => void;
  submit: (command: ModerationRequest) => void;
}) {
  const { t } = useDisplay();
  const [action, setAction] = useState<ModerationAction>(
    target.kind === "member" ? "timeout" : target.kind,
  );
  const [duration, setDuration] = useState(3600);
  const [drafts, setDrafts] = useState<
    Partial<Record<ModerationAction, string>>
  >({});
  const required = action === "ban" || action === "unban";
  const withReason = required || action === "timeout" || action === "kick";
  const reason = drafts[action]?.trim();
  const invalid = (required && !reason) || (drafts[action]?.length ?? 0) > 500;
  const actions: ModerationAction[] = target.timeoutUntil
    ? ["timeout", "clear", "kick", "ban"]
    : ["timeout", "kick", "ban"];
  return (
    <RoomDialog
      title={
        target.kind === "leave"
          ? t("{0} 나가기", serverName)
          : t(
              "{0} 님 {1}",
              target.label,
              target.kind === "member" ? t("제재") : t("차단 해제"),
            )
      }
      close={close}
    >
      <form
        className="moderation-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (busy || invalid) return;
          submit({
            action,
            userId: target.userId,
            reason: withReason && reason ? reason : undefined,
            durationSeconds: action === "timeout" ? duration : undefined,
            // 창을 연 뒤 제재가 바뀌었는지 서버가 판단하도록 화면에서 본 시각을 그대로 보낸다.
            expectedTimeoutUntil:
              action === "timeout" || action === "clear"
                ? (target.timeoutUntil ?? undefined)
                : undefined,
            expectedBannedAt: action === "unban" ? target.bannedAt : undefined,
          });
        }}
      >
        {target.kind === "member" && (
          <div
            role="group"
            aria-label={t("조치 선택")}
            className="role-options"
          >
            {actions.map((key) => (
              <button
                type="button"
                key={key}
                aria-pressed={key === action}
                onClick={() => setAction(key)}
              >
                {t(labels[key])}
              </button>
            ))}
          </div>
        )}
        <p>
          {t(effects[action])}
          {(action === "kick" || action === "leave") && " " + t(rejoin)}
        </p>
        {action === "timeout" && (
          <div
            role="group"
            aria-label={t("타임아웃 기간")}
            className="role-options"
          >
            {durations.map(([label, seconds]) => (
              <button
                key={seconds}
                type="button"
                aria-pressed={seconds === duration}
                onClick={() => setDuration(seconds)}
              >
                {t(label)}
              </button>
            ))}
          </div>
        )}
        {withReason && (
          <label>
            {t(labels[action])} {t("사유")}
            <textarea
              maxLength={500}
              rows={3}
              value={drafts[action] ?? ""}
              required={required}
              placeholder={
                required
                  ? t("사유를 입력해 주세요 (최대 500자)")
                  : t("선택 입력 (최대 500자)")
              }
              onChange={(e) =>
                setDrafts({ ...drafts, [action]: e.target.value })
              }
            />
          </label>
        )}
        <small>
          {t(
            "통화 종료와 음성 발언 제한, 감사 로그 연동은 아직 지원하지 않아요.",
          )}
        </small>
        <footer className="cr-actions">
          <button type="button" onClick={close}>
            {t("취소")}
          </button>
          <button
            type="submit"
            className={
              action === "clear" || action === "unban"
                ? "cr-primary"
                : "cr-destructive"
            }
            disabled={busy || invalid}
          >
            {t(labels[action])} {t("확인")}
          </button>
        </footer>
      </form>
    </RoomDialog>
  );
}
