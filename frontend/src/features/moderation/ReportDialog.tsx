import { useDisplay } from "../../shared/display/language";
import { useId, useLayoutEffect, useRef, useState } from "react";
import { CircleCheck, Info } from "lucide-react";
import { Link, useNavigate } from "react-router";
import { ApiError } from "../../shared/api/client";
import {
  checkAccount,
  currentMember,
  noteLoginRequired,
  useMember,
} from "../account/account";
import { RoomDialog } from "../room/RoomDialog";
import { useSession } from "../room/session";
import {
  reasonLabels,
  reportReasons,
  reportError,
  submitReport,
  type Reason,
  type ReportTarget,
} from "./reportApi";
import "../room/currentRoom.css";
import "./report.css";

export type { ReportTarget } from "./reportApi";

const titles = {
  USER: "계정 신고",
  MESSAGE: "신고하기",
  SERVER: "서버 신고",
  VOICE: "음성 채팅 신고",
};

type Props = { target: ReportTarget; close: () => void };

export function ReportDialog({ target, close }: Props) {
  const { t } = useDisplay();
  const member = useMember();
  const [reporter] = useState(member?.userId);
  const inRoom = useSession((s) => !!s.current);
  if (!member)
    return (
      <RoomDialog title={t("로그인이 필요해요")} close={close}>
        <p role="alert">
          {inRoom
            ? t("방에서 나간 뒤 로그인해 주세요.")
            : t("회원만 신고할 수 있어요.")}
        </p>
        {!inRoom && (
          <Link to="/screens/login" onClick={close}>
            {t("로그인")}
          </Link>
        )}
      </RoomDialog>
    );
  if (reporter !== member.userId)
    return (
      <RoomDialog title={t("계정이 변경됐어요")} close={close}>
        <p role="alert">{t("창을 닫고 신고할 대상을 다시 선택해 주세요.")}</p>
      </RoomDialog>
    );
  if (
    (target.kind === "USER" && target.id === reporter) ||
    (target.kind === "MESSAGE" && target.authorId === reporter)
  )
    return null;
  const key =
    target.kind === "VOICE"
      ? [target.kind, target.roomId, target.participantId, target.serverVoice]
      : [
          target.kind,
          target.id,
          target.kind === "SERVER" ? null : target.channelId,
        ];
  return (
    <Submission
      key={JSON.stringify(key)}
      reporter={reporter}
      target={target}
      close={close}
    />
  );
}

function Submission({ target, reporter, close }: Props & { reporter: string }) {
  const { t } = useDisplay();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const navigate = useNavigate();
  const [blocked, setBlocked] = useState<"expired" | "changed" | null>(null);
  const pending = useRef<AbortController | null>(null);
  useLayoutEffect(() => () => pending.current?.abort(), []);
  function dismiss() {
    pending.current?.abort();
    close();
    // 안내를 먼저 보여 준 뒤 갱신해야 명단과 함께 창이 사라져도 이유를 알 수 있다.
    if (blocked === "changed" && currentMember()?.userId === reporter)
      void checkAccount();
  }
  async function send(
    subject: ReportTarget,
    reason: Reason,
    description: string,
  ) {
    if (pending.current || done || currentMember()?.userId !== reporter) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setError("");
    const active = () =>
      !controller.signal.aborted && currentMember()?.userId === reporter;
    try {
      await submitReport(
        subject,
        reason,
        description,
        reporter,
        controller.signal,
      );
      if (active()) setDone(true);
    } catch (cause) {
      if (!active()) return;
      if (cause instanceof ApiError && cause.status === 401) {
        // 세션을 바꾸면 신고 창을 연 참여자 메뉴도 사라진다. 통화 중에는 먼저 안내한다.
        if (useSession.getState().current) {
          setBlocked("expired");
        } else {
          noteLoginRequired(cause);
          void navigate("/screens/login", { replace: true });
        }
      } else if (
        cause instanceof ApiError &&
        (cause.code === "ACCOUNT_UNAVAILABLE" ||
          (cause.status === 403 && cause.code === "FORBIDDEN"))
      )
        setBlocked("changed");
      else setError(reportError(cause, subject));
    } finally {
      pending.current = null;
      if (active()) setBusy(false);
    }
  }
  return (
    <RoomDialog title={t(titles[target.kind])} close={dismiss}>
      {done || blocked ? (
        <div className="report-result">
          {done ? (
            <p role="status">
              <CircleCheck aria-hidden="true" size={23} />
              {t("신고가 접수됐어요.")}
            </p>
          ) : (
            <p role="alert">
              {blocked === "changed"
                ? t("계정이 변경됐어요. 신고할 대상을 다시 선택해 주세요.")
                : t("로그인이 풀렸어요. 방에서 나간 뒤 다시 로그인해 주세요.")}
            </p>
          )}
          <footer className="cr-actions">
            <button type="button" className="cr-primary" onClick={dismiss}>
              {t("확인")}
            </button>
          </footer>
        </div>
      ) : (
        <ReportForm
          target={target}
          send={send}
          close={dismiss}
          busy={busy}
          error={error}
          reset={() => setError("")}
        />
      )}
    </RoomDialog>
  );
}

// 시안에는 전송 함수를 넘기지 않는다. 실제 요청은 신고 창에서만 시작한다.
export function ReportForm({
  target,
  send,
  close,
  busy = false,
  error,
  reset,
}: {
  target: ReportTarget;
  send?: (target: ReportTarget, reason: Reason, description: string) => void;
  close?: () => void;
  busy?: boolean;
  error?: string;
  reset?: () => void;
}) {
  const { t } = useDisplay();
  const [author, setAuthor] = useState(false);
  const [reason, select] = useState<Reason | null>(null);
  const [description, describe] = useState("");
  const id = useId();
  const subject: ReportTarget =
    author && target.kind === "MESSAGE"
      ? {
          kind: "USER",
          id: target.authorId,
          label: target.label,
          channelId: target.channelId,
          direct: target.direct,
        }
      : target;
  const kind = subject.kind === "VOICE" ? "USER" : subject.kind;
  const characters = Array.from(description);
  const size = characters.length;
  const required = reason === "OTHER";
  // 서버의 공백 판정에는 NEL과 문자 구분 기호도 포함된다.
  const blank = characters.every(
    (char) =>
      char.trim() === "" ||
      char === "\u0085" ||
      (char >= "\u001c" && char <= "\u001f"),
  );
  const invalid =
    size > 500 || description.includes("\0") || (required && blank);
  return (
    <form
      className="report-form"
      autoComplete="off"
      onSubmit={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!busy && reason && !invalid) send?.(subject, reason, description);
      }}
    >
      <div className="report-target">
        <strong>
          <bdi>{target.label}</bdi>
        </strong>
        {target.kind === "MESSAGE" && <p dir="auto">{target.preview}</p>}
        {target.kind === "MESSAGE" && target.inviteRoomName && (
          <p>
            {t("초대받은 방 ·")} <bdi>{target.inviteRoomName}</bdi>
          </p>
        )}
      </div>
      {target.kind === "MESSAGE" && (
        <fieldset disabled={busy} className="report-tabs">
          <legend className="sr-only">{t("신고 대상")}</legend>
          {["메시지", "작성자"].map((label, index) => (
            <button
              key={label}
              type="button"
              aria-pressed={author === Boolean(index)}
              onClick={() => {
                if (author !== Boolean(index)) {
                  setAuthor(Boolean(index));
                  select(null);
                  describe("");
                  reset?.();
                }
              }}
            >
              {t(label)}
            </button>
          ))}
        </fieldset>
      )}
      <fieldset className="report-reasons" disabled={busy}>
        <legend>{t("신고 사유")}</legend>
        <div>
          {reportReasons[kind].map((code) => (
            <label key={code}>
              <input
                type="radio"
                name={id}
                checked={reason === code}
                value={code}
                onChange={() => {
                  select(code);
                  reset?.();
                }}
              />
              {t(reasonLabels[code])}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="report-details">
        <div>
          <label htmlFor={id}>{t("상세 설명")}</label>{" "}
          <span>{required ? t("필수") : t("선택")}</span>
          <span id={id + "-count"}>{size} / 500</span>
        </div>
        {target.kind === "MESSAGE" && target.inviteRoomName && (
          <small>
            {t(
              "초대 메시지의 방 이름은 자동 저장되지 않아요. 필요하면 상세 설명에 적어 주세요.",
            )}
          </small>
        )}
        <textarea
          id={id}
          rows={2}
          disabled={busy}
          value={description}
          required={required}
          aria-invalid={invalid}
          aria-describedby={id + "-count"}
          placeholder={
            required
              ? t("신고 사유를 직접 입력해 주세요.")
              : t("필요한 내용만 적어 주세요.")
          }
          onChange={(e) => {
            describe(e.target.value);
            reset?.();
          }}
        />
        {invalid && (
          <p role="alert">
            {size > 500
              ? t("500자 이내로 입력해 주세요.")
              : description.includes("\0")
                ? t("사용할 수 없는 문자가 있어요.")
                : t("기타 사유는 상세 설명을 입력해 주세요.")}
          </p>
        )}
      </div>
      <p className="report-note">
        <Info size={16} aria-hidden="true" />
        <span>
          {kind === "MESSAGE"
            ? t(
                "신고한 메시지 한 건의 원문과 작성자 번호는 글이 삭제돼도 접수 후 90일간 보관해요.",
              )
            : subject.kind === "VOICE"
              ? t(
                  "게스트는 신고 대상에서 제외돼요. 음성이나 자막은 저장하지 않고 신고 내역만 90일간 보관해요.",
                )
              : t("신고 내역은 접수 후 90일간 보관해요.")}
        </span>
      </p>
      {error && <p role="alert">{t(error)}</p>}
      <footer className="cr-actions">
        {close && (
          <button type="button" onClick={close}>
            {t("취소")}
          </button>
        )}
        <button
          type="submit"
          className="cr-primary"
          disabled={!send || busy || !reason || invalid}
        >
          {busy ? t("접수 중…") : t("신고하기")}
        </button>
      </footer>
    </form>
  );
}
