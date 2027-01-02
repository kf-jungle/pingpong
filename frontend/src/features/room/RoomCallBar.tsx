import { useDisplay } from "../../shared/display/language";
import { useEffect, type ReactNode } from "react";
import { create } from "zustand";
import { Mic, MicOff, PhoneOff, X } from "lucide-react";
import { Link, useLocation } from "react-router";
import { connectionLabels } from "../call/callLabels";
import {
  awaitingCallRestore,
  leaveRoomCall,
  setRoomMicrophone,
  shareNotices,
  startRoomSound,
  stopRoomShare,
  useRoomCall,
} from "./roomCall";
import "./currentRoom.css";

// 통화와 제어 버튼은 한 벌만 유지한다. 메뉴가 접히거나 사라지면 다시 화면 위에 둔다.
const useCallSlot = create<HTMLDivElement | null>(() => null);
function attachSlot(element: HTMLDivElement | null) {
  useCallSlot.setState(element, true);
}

export function ServerCallSlot({ children }: { children?: ReactNode }) {
  return (
    <div ref={attachSlot} className="server-call-slot">
      {children ?? <CallBar docked />}
    </div>
  );
}

/** 통화 제어가 없는 화면에서도 마이크를 끄고 통화를 나갈 수 있게 한다. */
export function RoomCallBar() {
  const { pathname } = useLocation();
  const slot = useCallSlot();
  // 방 화면과 홈에는 제어 버튼이 있다. 방을 불러오지 못해 버튼이 사라지면 그 화면이 CallBar를 보여 준다.
  if (pathname === "/rooms/current" || pathname === "/screens/home")
    return null;
  return slot ? null : <CallBar />;
}

export function CallStatusRetry() {
  const { t } = useDisplay();
  const retry = useRoomCall((s) => s.retryStatus);
  if (!retry) return null;
  return (
    <div className="cr-actions">
      <p role="alert">
        {t("통화 상태를 서버에 알리지 못했어요. 다시 보내 주세요.")}
      </p>
      <button type="button" onClick={retry}>
        {t("상태 다시 보내기")}
      </button>
    </div>
  );
}

const NOTICE_MS = 10_000;

/** 공유 안내를 보여 준다. 읽을 시간을 주고 지우며, 화면이 가려진 동안은 시간을 세지 않는다. */
export function ShareNotice() {
  const { t } = useDisplay();
  const notice = useRoomCall((s) => s.shareNotice);
  useEffect(() => {
    // 소리 없이 보낸다는 안내는 공유하는 동안 계속 맞는 말이다.
    if (!notice || notice === shareNotices.silent) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const wait = () => {
      clearTimeout(timer);
      if (document.hidden) return;
      timer = setTimeout(
        () => useRoomCall.setState({ shareNotice: "" }),
        NOTICE_MS,
      );
    };
    wait();
    document.addEventListener("visibilitychange", wait);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", wait);
    };
  }, [notice]);
  return notice && <p role="status">{t(notice)}</p>;
}

export function CallBar({ docked = false }: { docked?: boolean }) {
  const { t } = useDisplay();
  const restoring = useRoomCall(awaitingCallRestore);
  const { call, connecting, error, retryStatus } = useRoomCall();
  const inRoom = useLocation().pathname === "/rooms/current";
  if (!call && !connecting && !error && !retryStatus)
    return docked ? (
      <Link className="web-return" to="/rooms/current">
        {t("방으로 돌아가기")}
      </Link>
    ) : null;
  const status = call
    ? "음성 " + connectionLabels[call.connection]
    : connecting
      ? restoring
        ? "통화 재연결 중"
        : "통화 연결 중"
      : "";
  const Icon = call?.micOn ? Mic : MicOff;
  return (
    <aside className="cr-ui cr-callbar" aria-label={t("음성 통화")}>
      {inRoom ? (
        status && <b>{t(status)}</b>
      ) : (
        <Link to="/rooms/current" title={t("방으로 돌아가기")}>
          {docked && status ? (
            <>
              {t(status)}
              <span className="sr-only"> {t("· 방으로 돌아가기")}</span>
            </>
          ) : (
            <>
              {status && t(status) + " · "}
              {t("방으로 돌아가기")}
            </>
          )}
        </Link>
      )}
      {call ? (
        <>
          {call.soundBlocked && (
            <button type="button" onClick={startRoomSound}>
              {t("소리 켜기")}
            </button>
          )}
          {call.sharing && (
            <>
              <span>{t("화면 공유 중")}</span>
              <button type="button" onClick={stopRoomShare}>
                {t("공유 종료")}
              </button>
            </>
          )}
          <button
            type="button"
            aria-label={t("마이크")}
            aria-pressed={call.micOn}
            title={call.micOn ? t("마이크 끄기") : t("마이크 켜기")}
            onClick={() => void setRoomMicrophone(!call.micOn)}
          >
            <Icon size={18} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="cr-danger"
            aria-label={t("통화 나가기")}
            title={t("통화 나가기")}
            disabled={restoring}
            onClick={leaveRoomCall}
          >
            <PhoneOff size={18} aria-hidden="true" />
          </button>
        </>
      ) : restoring ? null : (
        <button
          type="button"
          aria-label={connecting ? t("통화 연결 취소") : t("안내 닫기")}
          title={connecting ? t("통화 연결 취소") : t("안내 닫기")}
          onClick={leaveRoomCall}
        >
          <X size={18} aria-hidden="true" />
        </button>
      )}
      {error && <p role="alert">{t(error)}</p>}
      <ShareNotice />
      <CallStatusRetry />
    </aside>
  );
}
