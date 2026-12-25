import { useEffect, useRef, useState } from "react";
import { Headphones, Mic } from "lucide-react";
import { useGo } from "../../app/navigation";
import { enterGuestRoom, move, read, update, useDemo } from "../../app/store";
import { emptyConsent } from "./consent";
import { LanguageFields } from "./LanguageFields";
import { microphoneError } from "./useMicrophone";
import { isPartyInvite } from "./invitation";

import notice from "../../../../contracts/examples/guest-consent-v2.json";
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
  const { code, nickname, preview, rooms, server } = useDemo();
  const serverOnly = go.current === "code-ok" && !!code && !isPartyInvite(code);
  const room = rooms.find((r) => r.id === preview);
  const [accepted, setAccepted] = useState(false);
  const [ai, setAi] = useState(false);
  const [voice, setVoice] = useState(false);
  const [pending, setPending] = useState<"mic" | "saving" | null>(null);
  const retry = useRef<{ eventId: string; choice: GuestChoice } | null>(null);
  const [error, setError] = useState("");
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  const all = accepted && (serverOnly || (ai && voice));
  const label = all
    ? "입장하기"
    : accepted || ai || voice
      ? "남은 필수 항목에 동의하고 입장하기"
      : "필수 항목 모두 동의하고 입장하기";

  async function join(listenOnly: boolean) {
    if (pending) return;
    if (!nickname.trim()) {
      setError("닉네임을 입력해 주세요.");
      return;
    }
    setError("");
    const request = new AbortController();
    active.current = request;
    const mode = serverOnly ? "SERVER" : listenOnly ? "LISTEN" : "SPEAK";
    const choice: GuestChoice = {
      mode,
      roomId: serverOnly ? null : preview,
      termsChecked: accepted,
      aiChecked: mode === "SPEAK" && ai,
      voiceChecked: mode === "SPEAK" && voice,
    };
    try {
      if (mode === "SPEAK") {
        if (!navigator.mediaDevices?.getUserMedia) {
          setError(
            "마이크를 지원하는 브라우저에서 HTTPS 또는 localhost로 접속해 주세요.",
          );
          return;
        }
        setPending("mic");
        try {
          const stream = await navigator.mediaDevices.getUserMedia({
            audio: true,
            video: false,
          });
          stream.getTracks().forEach((track) => track.stop());
          if (request.signal.aborted) return;
        } catch (e) {
          if (request.signal.aborted) return;
          const reason = microphoneError(e);
          setError(
            reason === "denied"
              ? "주소창의 사이트 설정에서 마이크를 허용한 뒤 다시 입장해 주세요."
              : reason === "busy"
                ? "마이크를 사용 중인 앱을 닫고 다시 입장해 주세요."
                : "마이크 연결을 확인하거나 듣기만으로 입장해 주세요.",
          );
          return;
        }
      }
      if (read().preview !== preview || read().code !== code) return;
      setPending("saving");
      // 응답이 유실돼도 같은 결정을 다시 누르면 한 번만 기록한다.
      const previous = retry.current;
      if (
        !previous ||
        previous.choice.mode !== mode ||
        previous.choice.roomId !== choice.roomId ||
        previous.choice.termsChecked !== accepted ||
        previous.choice.aiChecked !== choice.aiChecked ||
        previous.choice.voiceChecked !== choice.voiceChecked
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
            aiProcessing: !listenOnly,
            voiceUse: !listenOnly,
          },
          micStatus: listenOnly ? "listenOnly" : "granted",
        }),
      );
    } catch (e) {
      if (!request.signal.aborted)
        setError(
          e instanceof ApiError && e.code === "INVALID_REQUEST"
            ? "동의문 버전을 확인할 수 없어요. 새로고침 후 다시 확인해 주세요."
            : "동의 이력을 저장하지 못했어요. 서버 연결을 확인하고 다시 시도해 주세요.",
        );
    } finally {
      if (!request.signal.aborted) setPending(null);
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
            <p className="mut">게스트 초대 · 로컬 시연</p>
            <h1>{serverOnly ? server : room?.title || room?.name}</h1>
            {serverOnly ? (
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
          <fieldset disabled={!!pending}>
            <label>
              닉네임
              <input
                className="rev-input"
                name="guest-name"
                maxLength={20}
                value={nickname}
                onChange={(e) => {
                  update({ nickname: e.currentTarget.value });
                  setError("");
                }}
              />
            </label>
            <LanguageFields />
            {!serverOnly && (
              <div className="guest-notice">
                <strong>
                  <Mic size={16} aria-hidden /> 마이크 권한만 확인하는 통역
                  시연이에요
                </strong>
                <p>
                  마이크를 즉시 끄며 음성을 저장하거나 전송하지 않아요. 동의를
                  거부해도 듣기만 할 수 있어요.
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
                <>
                  <Agreement
                    title="발화 시 AI 음성 처리 동의"
                    text={notice.speech}
                    checked={ai}
                    onChange={setAi}
                  />
                  <Agreement
                    title="발화 시 목소리 사용 동의"
                    text={notice.voice_use}
                    checked={voice}
                    onChange={setVoice}
                  />
                </>
              )}
            </div>
            <details className="guest-history">
              <summary>
                동의 이력은 로컬 서버에 <strong>24시간</strong> 보관해요
              </summary>
              <p>{notice.history}</p>
              <p>동의문 버전 {notice.version}</p>
            </details>
            {error && (
              <p role="alert" className="entry-error">
                {error}
              </p>
            )}
            <button
              type="button"
              className="btn pri big blk"
              onClick={() => void join(false)}
            >
              {pending === "mic"
                ? "마이크 권한 확인 중…"
                : pending === "saving"
                  ? "동의 이력 저장 중…"
                  : label}
            </button>
            {!serverOnly && (
              <button
                type="button"
                className="btn qui blk"
                onClick={() => void join(true)}
              >
                <Headphones size={16} aria-hidden />
                {accepted ? "마이크 없이 듣기만" : "이용약관에 동의하고 듣기만"}
              </button>
            )}
          </fieldset>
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
