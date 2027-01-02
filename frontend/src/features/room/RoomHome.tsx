import { useDisplay } from "../../shared/display/language";
import { useEffect, useRef, useState } from "react";
import { CircleHelp } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router";
import { ApiError } from "../../shared/api/client";
import {
  inviteInputError,
  isReentryDenied,
  previewInvite,
  requireRoomConnection,
  roomError,
  type Preview,
} from "./roomApi";
import { useMember } from "../account/account";
import { useInvitation } from "../onboarding/invitation";
import { entryWarning, needsConfirmation } from "./entryWarning";
import { invitePath, normalizeInviteInput, roomCode } from "./roomSchemas";
import { AvailableRoom } from "./RoomRecovery";
import "./roomHome.css";

const formatHint = "숫자 6자리 또는 PingPong 초대 링크를 입력해 주세요.";

function entryError(reason: unknown) {
  if (reason === "missing")
    return "입장 정보가 없어요. 초대 코드를 다시 입력해 주세요.";
  return inviteInputError(reason);
}

export function RoomHome() {
  const { t } = useDisplay();
  const navigate = useNavigate();
  const member = useMember();
  const { state, key, pathname } = useLocation();
  const [input, setInput] = useState("");
  const [feedback, setFeedback] = useState(() => ({
    message: entryError(state?.inviteError),
  }));
  const error = feedback.message;
  function setError(message: string) {
    setFeedback({ message });
  }
  const [checking, setChecking] = useState(false);
  const [retry, setRetry] = useState<string | null>(null);
  const fieldRef = useRef<HTMLInputElement>(null);
  const pending = useRef<AbortController | null>(null);
  const [help, setHelp] = useState(false);
  const [selection, setSelection] = useState([0, 0]);
  const composing = useRef(false);
  const pinRef = useRef<HTMLDivElement>(null);
  // 동일한 오류가 연속으로 발생해도 매번 다시 재생한다.
  useEffect(() => {
    if (
      !feedback.message ||
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    )
      return;
    const movement = pinRef.current?.animate?.(
      [0, -5, 5, -5, 5, 0].map((x) => ({ transform: `translateX(${x}px)` })),
      { duration: 320, easing: "ease-in-out" },
    );
    return () => movement?.cancel();
  }, [feedback]);

  useEffect(() => {
    if (entryError(state?.inviteError)) fieldRef.current?.focus();
    return () => {
      pending.current?.abort();
      pending.current = null;
    };
  }, [state?.inviteError, key]);

  function cancel() {
    pending.current?.abort();
    pending.current = null;
    setChecking(false);
    setRetry(null);
  }

  async function lookup(code: string) {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setChecking(true);
    setError("");
    setRetry(null);
    // 초대 정보와 거절 결과 모두 한 번만 조회한다. 코드와 링크는 방문 기록에 넣지 않는다.
    function openInvite(result: { preview: Preview } | { denial: ApiError }) {
      useInvitation.setState({
        pending: { code, ...result, originKey: key },
        failure: null,
      });
      void navigate("/rooms/join", { state: { inviteFrom: key } });
    }
    try {
      requireRoomConnection();
      const preview = await previewInvite(code, controller.signal);
      if (controller.signal.aborted) return;
      openInvite({ preview });
    } catch (cause) {
      if (controller.signal.aborted) return;
      if (isReentryDenied(cause)) return openInvite({ denial: cause });
      setError(roomError(cause));
      if (!(cause instanceof ApiError && inviteInputError(cause.code)))
        setRetry(code);
      fieldRef.current?.select();
    } finally {
      if (pending.current === controller) {
        pending.current = null;
        setChecking(false);
      }
    }
  }

  function check(field: HTMLInputElement, pasted?: string) {
    if (composing.current) return;
    const raw = (pasted ?? field.value).normalize("NFKC").trim();
    if (pending.current && raw === input && pasted === undefined) return;
    cancel();
    const value = normalizeInviteInput(raw, input);
    const link = invitePath.exec(value)?.[1];
    // 임의 문자열 속 숫자나 긴 번호 일부를 다른 방의 코드로 조회하지 않는다.
    if (!link && raw.replace(/[\s-]/g, "") !== value) {
      // 미완성 입력은 기존처럼 숫자만 남기되 잘못된 붙여넣기로 자동 이동하지 않는다.
      const partial =
        value && !roomCode.safeParse(value).success ? value : input;
      field.value = partial;
      setInput(partial);
      if (pasted !== undefined) field.select();
      setError(formatHint);
      return;
    }
    const code = link ?? value;
    // 긴 링크는 투명 입력란에 남기지 않는다.
    const digits = link && !roomCode.safeParse(link).success ? "" : code;
    field.value = digits;
    setInput(digits);
    setSelection([digits.length, digits.length]);
    setError("");
    if (link || roomCode.safeParse(digits).success) void lookup(code);
    else if (pasted !== undefined) setError(formatHint);
  }

  return (
    <div className="web-entry">
      {state?.leftMessage && <p role="status">{t(state.leftMessage)}</p>}
      {state?.roomAccessLost && (
        <p role="alert">
          {t(
            "방이 종료됐거나 입장 권한이 만료됐어요. 새 초대 코드를 입력해 주세요.",
          )}
        </p>
      )}
      <Link className="btn pri blk" to="/rooms/new" state={{ guest: true }}>
        {member ? t("임시방 만들기") : t("게스트로 방 만들기")}
      </Link>
      {pathname !== "/rooms/new" && <AvailableRoom disabled={checking} />}
      <div className="fld">
        <div className="invite-label">
          <label htmlFor="room-invite">{t("초대 코드 또는 링크")}</label>
          <button
            type="button"
            aria-label={t("입장 도움말")}
            aria-expanded={help}
            onClick={() => setHelp(!help)}
          >
            <CircleHelp size={17} aria-hidden="true" />
          </button>
        </div>
        {help && (
          <div className="invite-help">
            {t(
              "숫자 6자리를 입력하거나 초대 링크를 붙여 넣으면 방 정보를 확인해요.",
            )}
          </div>
        )}
        <div ref={pinRef} className="invite-pin" data-error={!!error}>
          <input
            ref={fieldRef}
            id="room-invite"
            name="invite"
            inputMode="numeric"
            autoComplete="off"
            spellCheck={false}
            aria-invalid={!!error}
            aria-describedby={error ? "invite-error" : "invite-hint"}
            onCompositionStart={() => {
              cancel();
              composing.current = true;
            }}
            onCompositionEnd={(event) => {
              composing.current = false;
              check(event.currentTarget);
            }}
            onPaste={(event) => {
              event.preventDefault();
              check(
                event.currentTarget,
                event.clipboardData.getData("text/plain"),
              );
            }}
            onChange={(event) => check(event.currentTarget)}
            onSelect={({ currentTarget }) =>
              setSelection([
                currentTarget.selectionStart ?? 0,
                currentTarget.selectionEnd ?? 0,
              ])
            }
            onBlur={() => {
              if (input && input.length < 6 && !error && !checking)
                setError(formatHint);
            }}
            onKeyDown={(event) => {
              if (
                event.key !== "Enter" ||
                event.nativeEvent.isComposing ||
                composing.current
              )
                return;
              event.preventDefault();
              if (checking) return;
              if (retry) void lookup(retry);
              else if (
                roomCode.safeParse(input).success &&
                error !== formatHint
              )
                void lookup(input);
              else setError(formatHint);
            }}
          />
          <div aria-hidden="true">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <span
                key={i}
                className={
                  i >= selection[0] && i < selection[1]
                    ? "selected"
                    : i === selection[0]
                      ? "cursor"
                      : undefined
                }
              >
                {input[i]}
              </span>
            ))}
          </div>
        </div>
        <span id="invite-hint" className="sr-only">
          {t("숫자 6자리 또는 초대 링크를 입력하면 방 정보로 이동해요.")}
        </span>
        {checking && <p role="status">{t("초대를 확인하고 있어요.")}</p>}
        {error && (
          <p id="invite-error" role="alert">
            {t(error)}
            {retry && (
              <button type="button" onClick={() => void lookup(retry)}>
                {t("다시 확인")}
              </button>
            )}
          </p>
        )}
        {needsConfirmation("join") && (
          <p role="status">{t(entryWarning.join)}</p>
        )}
      </div>
    </div>
  );
}
