import { useDisplay } from "../../shared/display/language";
import { useCallback, useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router";
import { ApiError } from "../../shared/api/client";
import { RoomDialog } from "./RoomDialog";
import {
  currentRoomSession,
  inRoomElsewhere,
  resumeRoom,
  roomError,
  type ActiveRoom,
} from "./roomApi";
import { useSession } from "./session";
import { useInvitation } from "../onboarding/invitation";
import { noteLoginRequired } from "../account/account";

// 방 화면만 자동 복귀한다. 홈과 초대 화면에서 둘러보는 동안에는 기존 탭의 토큰을 교체하지 않는다.
export function RoomRecovery({
  auto = false,
  code,
  disabled = false,
}: {
  auto?: boolean;
  code?: string;
  disabled?: boolean;
}) {
  const { t } = useDisplay();
  const navigate = useNavigate();
  const [transfer, setTransfer] = useState<ActiveRoom | null>(null);
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(auto);
  const request = useRef<AbortController | null>(null);

  const recover = useCallback(
    async (confirmed?: ActiveRoom) => {
      if (request.current || useSession.getState().current) return;
      const controller = new AbortController();
      const { signal } = controller;
      request.current = controller;
      setPending(true);
      setMessage("");
      setTransfer(null);
      try {
        let previous = confirmed ?? (await currentRoomSession(signal));
        if (
          auto &&
          !confirmed &&
          (previous.state === "confirm_transfer" ||
            previous.state === "pending")
        ) {
          // 새로고침 도중 닫히는 이전 연결을 바로 다른 탭으로 판단하지 않는다.
          await new Promise((resolve) => setTimeout(resolve, 600));
          signal.throwIfAborted();
          const latest = await currentRoomSession(signal);
          if (
            "participantId" in latest &&
            (latest.roomId !== previous.roomId ||
              latest.participantId !== previous.participantId)
          )
            throw new ApiError("ROOM_SESSION_CHANGED", 409);
          previous = latest;
        }
        if (signal.aborted || useSession.getState().current) return;
        if (!("participantId" in previous)) {
          setMessage(
            previous.state === "no_session"
              ? "이 브라우저의 입장 정보를 확인할 수 없어요. 로그인하거나 초대 코드로 다시 입장해 주세요."
              : "현재 참여 중인 방이 없어요.",
          );
          return;
        }
        if (previous.state === "pending") {
          setMessage("이전 연결을 확인 중이에요. 잠시 후 다시 확인해 주세요.");
          return;
        }
        if (previous.state === "confirm_transfer" && !confirmed) {
          setTransfer(previous);
          return;
        }
        const resumed = await resumeRoom(previous, signal, code);
        if (signal.aborted || useSession.getState().current) return;
        useSession.setState({ current: { ...resumed, entryCode: code } });
        if (code && useInvitation.getState().pending?.code === code)
          useInvitation.setState({ pending: null });
        if (!auto) void navigate("/rooms/current", { replace: true });
      } catch (error) {
        if (signal.aborted) return;
        noteLoginRequired(error);
        if (error instanceof ApiError && error.code === "LOGIN_REQUIRED")
          void navigate("/screens/login");
        else setMessage(roomError(error));
      } finally {
        if (request.current === controller) {
          request.current = null;
          setPending(false);
        }
      }
    },
    [auto, code, navigate],
  );

  useEffect(() => {
    let mounted = true;
    if (auto)
      queueMicrotask(() => {
        if (mounted) void recover();
      });
    return () => {
      mounted = false;
      request.current?.abort();
      request.current = null;
    };
  }, [auto, recover]);

  function cancel() {
    setTransfer(null);
    if (auto) void navigate("/screens/login", { replace: true });
  }

  return (
    <section
      className={auto ? "room-card" : "cr-ui cr-feedback"}
      onClick={(e) => e.stopPropagation()}
    >
      {message && <p role="status">{t(message)}</p>}
      {pending ? (
        <p role="status">{t("참여 중인 방을 확인하고 있어요.")}</p>
      ) : (
        <button
          type="button"
          disabled={disabled}
          onClick={() => void recover()}
        >
          {message ? t("참여 상태 다시 확인") : t("기존 방으로 돌아가기")}
        </button>
      )}
      {auto && !pending && (
        <Link to="/screens/code">{t("초대 코드 입력")}</Link>
      )}
      {transfer && (
        <RoomDialog title={t("여기서 이어갈까요?")} close={cancel}>
          <p>
            {t(
              "다른 화면에서 이 방을 사용 중이에요. 여기서 이어가면 이전 화면의 연결이 끊어져요.",
            )}
          </p>
          <footer className="cr-actions">
            <button type="button" onClick={cancel}>
              {t("취소")}
            </button>
            <button
              type="button"
              className="cr-primary"
              onClick={() => void recover(transfer)}
            >
              {t("여기서 이어가기")}
            </button>
          </footer>
        </RoomDialog>
      )}
    </section>
  );
}

/** 다른 기기에서 나왔는지만 확인한다. 나왔으면 막힌 입장 안내를 지워 다시 입장할 수 있게 한다. */
export function ElsewhereCheck({ onLeft }: { onLeft: () => void }) {
  const { t } = useDisplay();
  const check = useMutation({
    mutationFn: () => currentRoomSession(AbortSignal.timeout(10000)),
    networkMode: "always",
  });
  return (
    <button
      type="button"
      className="room-recheck"
      disabled={check.isPending}
      // 확인하는 사이 다시 입장을 요청하면 이 버튼은 사라진다. 늦은 결과가 새 요청을 지우지 않게 여기서 넘긴다.
      onClick={() => check.mutate(undefined, { onSuccess: onLeft })}
    >
      {check.isPending ? t("확인 중…") : t("참여 상태 다시 확인")}
    </button>
  );
}

// 조회만으로 다른 탭의 연결을 넘겨받지 않는다. 복귀를 누르면 최신 상태를 다시 확인한다.
export function AvailableRoom({
  code,
  disabled,
}: {
  code?: string;
  disabled?: boolean;
}) {
  const { t } = useDisplay();
  const current = useSession((s) => s.current);
  const status = useQuery({
    queryKey: ["room", "available"],
    enabled: !current,
    queryFn: ({ signal }) => currentRoomSession(signal),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: true,
  });
  if (current)
    return (
      <Link className="btn blk" to="/rooms/current">
        {t("기존 방으로 돌아가기")}
      </Link>
    );
  if (status.isError)
    return (
      <>
        {inRoomElsewhere(status.error) && (
          <p role="alert">{t(roomError(status.error))}</p>
        )}
        <button
          type="button"
          className="room-recheck"
          disabled={disabled || status.isFetching}
          onClick={() => void status.refetch()}
        >
          {t("참여 상태 다시 확인")}
        </button>
      </>
    );
  if (!status.data || !("participantId" in status.data)) return null;
  return <RoomRecovery code={code} disabled={disabled} />;
}
