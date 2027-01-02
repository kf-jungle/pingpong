import { RoomRecovery } from "../room/RoomRecovery";
import { useEffect, useRef, useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router";
import { MicOff } from "lucide-react";
import { useGo } from "../../app/navigation";
import { enterGuestRoom, move, read, update, useDemo } from "../../app/store";
import { useSession } from "../room/session";
import {
  entryOutcomeUnknown,
  isReentryDenied,
  nameLengthError,
  nicknameLimit,
  previewInvite,
  roomEntryError,
  roomError,
} from "../room/roomApi";
import {
  canRetryInvite,
  entryWarning,
  needsConfirmation,
} from "../room/entryWarning";
import { joinByInvite } from "./consentApi";
import { emptyConsent, prepareEntry } from "./consent";
import { LanguageFields } from "./LanguageFields";
import { isPartyInvite } from "./invitation";
import { ReentryDenied } from "../room/ReentryDenied";

import demoNotice from "../../../../contracts/examples/guest-consent-v6.json";
import { roomEntryNotice } from "./roomEntryNotice";
import { saveGuestEntry, type GuestChoice } from "./guestConsentApi";
import { ApiError } from "../../shared/api/client";

function Agreement({
  title,
  text,
  checked,
  onChange,
}: {
  title: string;
  text: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <div className="guest-option">
        <label className="pp-check">
          <input
            type="checkbox"
            checked={checked}
            onChange={(e) => onChange(e.target.checked)}
          />{" "}
          {title} <span className="mut">(필수)</span>
        </label>
        <button
          type="button"
          className="btn lnk"
          aria-expanded={open}
          aria-label={title + " " + (open ? "접기" : "보기")}
          onClick={() => setOpen(!open)}
        >
          {open ? "접기" : "보기"}
        </button>
      </div>
      {open && <p className="guest-detail">{text}</p>}
    </div>
  );
}

export function GuestScreen() {
  const go = useGo();
  const navigate = useNavigate();
  const { state } = useLocation();
  const { code, nickname, preview, rooms, server } = useDemo();
  const previewData = useDemo((s) => s.invitePreview);
  const invite =
    go.current === "code-ok" && previewData?.code === code ? previewData : null;
  const serverOnly =
    !invite && go.current === "code-ok" && !!code && !isPartyInvite(code);
  const notice = invite ? roomEntryNotice : demoNotice;
  const room = rooms.find((r) => r.id === preview);
  const [accepted, setAccepted] = useState(false);
  const [ai, setAi] = useState(false);
  const [pending, setPending] = useState(false);
  const retry = useRef<{ eventId: string; choice: GuestChoice } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  const [denial, setDenial] = useState<{
    invite: typeof invite;
    error: ApiError;
  } | null>(null);
  const [rejectedFull, setRejectedFull] = useState(false);
  const [retryCode, setRetryCode] = useState<string | null>(null);
  const atCapacity = !!invite && invite.participants >= invite.capacity;
  useEffect(() => {
    if (!atCapacity) return;
    let cancelled = false;
    void canRetryInvite(code).then(
      (matches) => {
        if (!cancelled) setRetryCode(matches ? code : null);
      },
      () => {
        if (!cancelled) setError("이전 입장 정보를 확인할 수 없어요.");
      },
    );
    return () => {
      cancelled = true;
    };
  }, [atCapacity, code]);
  const full = rejectedFull || (atCapacity && retryCode !== code);

  // 새로고침으로 초대 정보가 사라진 경우 실제 입장이 시연용 동의로 바뀌면 안 된다.
  if (go.current === "code-ok" && !invite && state?.numericInvite === true) {
    return <Navigate replace to="/screens/code" />;
  }
  if (invite && denial?.invite === invite)
    return <ReentryDenied code={code} error={denial.error} />;

  async function refreshInvite() {
    if (!invite || pending) return;
    const request = new AbortController();
    active.current = request;
    setPending(true);
    try {
      const preview = await previewInvite(code, request.signal);
      if (
        request.signal.aborted ||
        read().invitePreview !== invite ||
        read().code !== code
      )
        return;
      update({ invitePreview: { ...preview, code } });
      setRejectedFull(preview.participants >= preview.capacity);
      setError(null);
    } catch (e) {
      if (request.signal.aborted) return;
      if (isReentryDenied(e)) setDenial({ invite, error: e });
      else setError(roomError(e));
    } finally {
      if (!request.signal.aborted) setPending(false);
    }
  }
  const all = accepted && (serverOnly || ai);
  const label = all
    ? "입장하기"
    : accepted || ai
      ? "남은 필수 항목에 동의하고 입장하기"
      : "필수 항목 모두 동의하고 입장하기";

  async function join() {
    if (pending || full) return;
    if (!nickname.trim()) {
      setError("닉네임을 입력해 주세요.");
      return;
    }
    const lengthError = nameLengthError(nickname, nicknameLimit);
    if (invite && lengthError) {
      setError(lengthError);
      return;
    }
    setError(null);
    const request = new AbortController();
    active.current = request;
    const mode = serverOnly ? "SERVER" : "SPEAK";
    const choice: GuestChoice = {
      mode,
      roomId: serverOnly ? null : preview,
      termsChecked: accepted,
      aiChecked: mode === "SPEAK" && ai,
    };
    try {
      if (read().preview !== preview || read().code !== code) return;
      setPending(true);
      if (invite) {
        if (useSession.getState().current) {
          setError(
            "이미 참여 중인 방이 있어요. 한 번에 한 방에만 참여할 수 있어요.",
          );
          return;
        }
        const entry = prepareEntry({
          ...read(),
          termsAccepted: true,
          consent: { ...emptyConsent, aiProcessing: true },
        });
        if (!entry) throw new ApiError("INVALID_REQUEST", 422);
        const session = await joinByInvite(code, entry, request.signal);
        // 화면이 바뀌어도 서버에서 확정된 참여 정보를 잃지 않는다.
        const roomEntry = { ...entry, session };
        useSession.setState({
          current: { ...session, entryCode: code, entry: roomEntry },
        });
        if (
          request.signal.aborted ||
          read().invitePreview !== invite ||
          read().code !== code
        )
          return;
        void navigate("/rooms/current", { replace: true });
        return;
      }
      // 응답이 유실돼도 같은 결정을 다시 누르면 한 번만 기록한다.
      const previous = retry.current;
      if (
        !previous ||
        previous.choice.mode !== mode ||
        previous.choice.roomId !== choice.roomId ||
        previous.choice.termsChecked !== accepted ||
        previous.choice.aiChecked !== choice.aiChecked
      ) {
        retry.current = { eventId: crypto.randomUUID(), choice };
      }
      const receiptId = await saveGuestEntry(
        retry.current!.eventId,
        choice,
        request.signal,
      );
      if (
        request.signal.aborted ||
        read().preview !== preview ||
        read().code !== code
      )
        return;
      if (serverOnly) {
        move(null);
        update({ guest: true, consent: emptyConsent, micStatus: "idle" });
        go("guest-board");
        return;
      }
      go(
        enterGuestRoom({
          receiptId,
          termsAccepted: true,
          consent: {
            ...emptyConsent,
            aiProcessing: true,
          },
        }),
      );
    } catch (e) {
      if (invite && !request.signal.aborted) {
        if (isReentryDenied(e)) return setDenial({ invite, error: e });
        if (e instanceof ApiError && e.code === "ROOM_FULL")
          setRejectedFull(true);
        const messages: Record<string, string> = {
          INVITE_EXPIRED: "초대가 만료됐어요. 새 코드를 요청해 주세요.",
          INVITE_NOT_FOUND: "초대 코드를 다시 확인해 주세요.",
          ROOM_FULL: "방 정원이 찼어요.",
          CONSENT_REQUIRED: "필수 동의 항목을 확인해 주세요.",
          TOO_MANY_REQUESTS: "잠시 후 다시 시도해 주세요.",
        };
        setError(
          e instanceof ApiError && e.status === 501
            ? "초대 입장 기능을 준비 중이에요."
            : entryOutcomeUnknown(e) &&
                !(e instanceof ApiError && e.status === 429)
              ? "입장 결과를 확인하지 못했어요. 같은 초대와 프로필로 다시 시도해 주세요."
              : (e instanceof ApiError && messages[e.code]) ||
                roomEntryError(e),
        );
        return;
      }
      if (!request.signal.aborted)
        setError(
          e instanceof ApiError && e.code === "INVALID_REQUEST"
            ? "동의문 버전을 확인할 수 없어요. 새로고침 후 다시 확인해 주세요."
            : "동의 이력을 저장하지 못했어요. 서버 연결을 확인하고 다시 시도해 주세요.",
        );
    } finally {
      if (!request.signal.aborted) setPending(false);
    }
  }
  return (
    <div className="gt gt-c guest-entry">
      <section className="gt-l t-b">
        <p className="brand">
          <img className="pp-lockup" src="/wordmark.svg" alt="PingPong" />
        </p>
      </section>
      <section className="gt-r t-m">
        <div className="gt-in">
          <header className="x-gp">
            <p className="mut">
              {invite
                ? "게스트 초대 · 실제 방 입장"
                : "게스트 초대 · 통화 시연"}
            </p>
            <h1>
              {invite
                ? invite.name
                : serverOnly
                  ? server
                  : room?.title || room?.name}
            </h1>
            {invite ? (
              <p className="mut">
                {invite.participants}/{invite.capacity}명
              </p>
            ) : serverOnly ? (
              <p className="mut">서버에서 참여할 음성방을 고르세요.</p>
            ) : (
              room && (
                <p className="mut">
                  {room.title && room.name + " · "}
                  {room.members.length}/{room.capacity}명
                </p>
              )
            )}
          </header>
          {invite && !needsConfirmation("join") && (
            <RoomRecovery key={code} code={code} disabled={pending} />
          )}
          {invite && full && (
            <>
              <p role="alert" className="entry-error">
                {error ?? "방 정원이 찼어요."}
              </p>
              <button
                type="button"
                className="btn pri big blk"
                disabled={pending}
                onClick={() => void refreshInvite()}
              >
                {pending ? "확인 중…" : "빈자리 다시 확인"}
              </button>
            </>
          )}
          {!full && (
            <fieldset disabled={pending}>
              <label>
                닉네임
                <input
                  className="rev-input"
                  name="guest-name"
                  maxLength={invite ? undefined : nicknameLimit}
                  value={nickname}
                  onChange={(e) => {
                    update({ nickname: e.currentTarget.value });
                    setError(null);
                  }}
                />
              </label>
              <LanguageFields />
              {!serverOnly && (
                <div className="guest-notice">
                  <strong>
                    <MicOff size={16} aria-hidden /> 마이크를 끄고 입장해요
                  </strong>
                  <p>
                    {invite
                      ? "말하고 싶을 때 마이크를 켜 주세요. 켜면 음성이 통화 및 AI 통역을 위해 처리될 수 있어요."
                      : "말하고 싶을 때 마이크를 켜 주세요. 시연에서는 권한만 확인하고 음성을 저장하거나 전송하지 않아요."}
                  </p>
                </div>
              )}
              <div className="guest-options">
                <Agreement
                  title="게스트 이용약관"
                  text={notice.terms}
                  checked={accepted}
                  onChange={setAccepted}
                />
                {!serverOnly && (
                  <Agreement
                    title="음성 사용 및 AI 통역 처리 동의"
                    text={[
                      notice.speech,
                      notice.translation,
                      notice.additional_transfer,
                      ...(invite
                        ? [
                            roomEntryNotice.ai_text,
                            roomEntryNotice.call_text,
                            roomEntryNotice.voice_command,
                          ]
                        : []),
                    ].join("\n\n")}
                    checked={ai}
                    onChange={setAi}
                  />
                )}
              </div>
              <details className="guest-history">
                <summary>
                  동의 이력은 서버에 <strong>24시간</strong> 보관해요
                </summary>
                <p>{notice.history}</p>
                <p>동의문 버전 {notice.version}</p>
              </details>
              {invite && !pending && needsConfirmation("join") && (
                <p role="status">{entryWarning.join}</p>
              )}
              {error && (
                <p role="alert" className="entry-error">
                  {error}
                </p>
              )}
              <button
                type="button"
                className="btn pri big blk"
                onClick={() => void join()}
              >
                {pending
                  ? invite
                    ? "입장 확인 중…"
                    : "동의 이력 저장 중…"
                  : label}
              </button>
            </fieldset>
          )}
          <div className="guest-links">
            {go.current === "code-ok" ? (
              <button className="btn lnk" type="button" data-go="code">
                초대 코드 바꾸기
              </button>
            ) : (
              <button
                type="button"
                className="btn lnk"
                onClick={() => go.back("code")}
              >
                뒤로
              </button>
            )}
            <button className="btn lnk" type="button" data-go="login">
              로그인
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
