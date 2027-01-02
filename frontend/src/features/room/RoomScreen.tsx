import { useDisplay } from "../../shared/display/language";
import { partyListPath } from "../party/partyNavigation";
import { inviteCodeFromPath } from "./roomSchemas";
import { RoomRecovery } from "./RoomRecovery";
import { type ReactNode, useEffect, useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router";
import { useIsMutating, useQuery } from "@tanstack/react-query";
import { ApiError } from "../../shared/api/client";
import { useMember } from "../account/account";
import { useInvitation } from "../onboarding/invitation";
import { WebScreen } from "../../app/WebScreen";
import { ReentryDenied } from "./ReentryDenied";
import { RoomDialog } from "./RoomDialog";
import { useRoomSession } from "./roomSession";
import { useRoom } from "./useRoom";
import { CurrentRoom, RoomPreview } from "./CurrentRoom";
import { entryWarning, needsConfirmation } from "./entryWarning";
import { EntryForm } from "./EntryForm";
import {
  inviteInputError,
  isReentryDenied,
  previewInvite,
  requireRoomConnection,
  roomError,
  type Preview,
  type RoomSession,
} from "./roomApi";
import { useSession } from "./session";
import "./room.css";

function Invite({ code, preview }: { code: string; preview?: Preview }) {
  const { t } = useDisplay();
  const { state } = useLocation();
  const member = useMember();
  const query = useQuery({
    queryKey: ["invite", code],
    // 오프라인에서도 대기 화면에 머물지 않고 재시도 방법을 보여 준다.
    networkMode: "always",
    queryFn: ({ signal }) => {
      requireRoomConnection();
      return previewInvite(code, signal);
    },
    // 숫자 코드는 입력 화면에서 확인한 정보를 그대로 보여 준다.
    initialData: preview,
    refetchOnMount: false,
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  // 재조회가 거절되면 이전 성공 응답으로 입장 폼을 다시 열지 않는다.
  if (isReentryDenied(query.error))
    return <ReentryDenied code={code} error={query.error} />;
  if (query.isPending)
    return <p role="status">{t("초대를 확인하고 있어요.")}</p>;
  if (
    state?.partySearch &&
    (import.meta.env.DEV || member) &&
    query.isError &&
    !query.data &&
    query.error instanceof ApiError &&
    inviteInputError(query.error.code)
  )
    return (
      <Navigate
        to={partyListPath(state.partySearch)}
        replace
        state={{ partySearch: state.partySearch, partyError: query.error.code }}
      />
    );
  if (
    !import.meta.env.DEV &&
    query.isError &&
    !query.data &&
    query.error instanceof ApiError &&
    inviteInputError(query.error.code)
  )
    return (
      <Navigate
        to="/screens/login"
        replace
        state={{ inviteError: query.error.code }}
      />
    );
  if (query.isError && !query.data)
    return (
      <section className="room-card">
        <p role="alert">{t(roomError(query.error))}</p>
        <button onClick={() => void query.refetch()}>{t("다시 확인")}</button>
      </section>
    );
  return (
    <EntryForm
      invite={{
        refreshError: query.error,
        code,
        preview: query.data,
        checking: query.isFetching,
        refresh: () => query.refetch(),
      }}
    />
  );
}

function BlockedEntry() {
  const { t } = useDisplay();
  const navigate = useNavigate();
  const close = () => void navigate("/rooms/current", { replace: true });
  return (
    <RoomDialog title={t("이미 참여 중인 방이 있어요")} close={close}>
      <p>
        {t(
          "한 번에 한 방에만 참여할 수 있어요. 현재 방에서 ‘방 나가기’를 누른 뒤 새 방을 만들거나 다른 방에 입장해 주세요.",
        )}
      </p>
      <footer className="cr-actions">
        <button type="button" onClick={close}>
          {t("취소")}
        </button>
        <Link to="/rooms/current" className="cr-primary" replace>
          {t("현재 방으로 돌아가기")}
        </Link>
      </footer>
    </RoomDialog>
  );
}

function CheckRoom({ session, code }: { session: RoomSession; code: string }) {
  const { t } = useDisplay();
  const [blocked, setBlocked] = useState(false);
  const room = useRoom(session);
  const failed = useRoomSession(
    (s) => s.connectionState === "disconnected" || !!s.syncErrorCode,
  );
  if (!blocked) {
    if (!room && !failed)
      return <p role="status">{t("참여 중인 방을 확인하고 있어요.")}</p>;
    const invite = room?.invite;
    if (
      invite &&
      (new URL(invite.url).pathname === "/i/" + code || invite.code === code)
    )
      return <Navigate to="/rooms/current" replace />;
    // 진입 시 한 번만 판정해 재조회로 안내창과 포커스를 잃지 않도록 한다.
    setBlocked(true);
  }
  return <BlockedEntry />;
}

export function RoomScreen({ home }: { home?: ReactNode }) {
  const { t } = useDisplay();
  const { pathname, state } = useLocation();
  const link = inviteCodeFromPath(pathname);
  const current = useSession((s) => s.current);
  // 퇴장 시 세션이 먼저 지워지고 화면이 바뀐다. 이 사이에 자동 복귀를 시작하지 않는다.
  const [showedRoom, setShowedRoom] = useState(!!current);
  // 입장 요청이 끝날 때까지 폼을 유지한다.
  const entering = useIsMutating({ mutationKey: ["room", "entry"] }) > 0;
  // 입장 성공으로 초대가 지워져도 화면 이동이 끝날 때까지 현재 폼을 유지한다.
  const [pending] = useState(() => useInvitation.getState().pending);
  // 뒤로 가기로 연 과거 화면에서 나중에 입력한 초대를 사용하지 않는다.
  const invite = pending?.originKey === state?.inviteFrom ? pending : null;
  useEffect(() => {
    if (pathname.startsWith("/rooms/") || link !== null)
      document.title = t("임시방") + " · PingPong";
  }, [pathname, link, t]);
  if (pathname === "/rooms/current") {
    if (current) {
      if (!showedRoom) setShowedRoom(true);
      return <CurrentRoom session={current} />;
    }
    if (showedRoom)
      return entering ? (
        <main className="room-page">
          <p role="status">새 방을 만들고 있어요.</p>
        </main>
      ) : null;
  }
  if (import.meta.env.DEV && pathname === "/rooms/preview")
    return <RoomPreview />;
  if (
    !import.meta.env.DEV &&
    (pathname === "/" || pathname.startsWith("/screens/"))
  )
    return <WebScreen />;
  if (
    !import.meta.env.DEV &&
    !["/rooms/new", "/rooms/join", "/rooms/current"].includes(pathname) &&
    link === null
  )
    return <Navigate to="/" replace />;
  const backdrop =
    import.meta.env.DEV && !state?.guest ? home : <WebScreen backdrop />;
  const code = link ?? (pathname === "/rooms/join" ? invite?.code : undefined);
  if (current && !entering) {
    // 목소리 등록은 입장 후 본인이 선택한다.
    if (
      !showedRoom &&
      current.entry &&
      "termsAccepted" in current.entry &&
      current.entryCode === code &&
      (code || pathname === "/rooms/new")
    ) {
      return <Navigate to="/rooms/current" replace />;
    }
    if (code && code === current.entryCode)
      return <Navigate to="/rooms/current" replace />;
    return (
      <>
        {backdrop}
        {code ? (
          <CheckRoom
            key={`${current.roomId}:${current.participantId}:${code}`}
            session={current}
            code={code}
          />
        ) : (
          <BlockedEntry />
        )}
      </>
    );
  }
  if (pathname === "/rooms/new")
    return (
      <>
        {backdrop}
        <EntryForm />
      </>
    );
  if (pathname === "/rooms/join" && invite?.denial)
    return <ReentryDenied code={invite.code} error={invite.denial} />;
  if (pathname === "/rooms/join" && !invite && state?.partySearch)
    return (
      <Navigate
        to={partyListPath(state.partySearch)}
        replace
        state={{ partySearch: state.partySearch }}
      />
    );
  if (!import.meta.env.DEV && pathname === "/rooms/join" && !invite)
    return (
      <Navigate
        to="/screens/login"
        replace
        state={{ inviteError: "missing" }}
      />
    );
  return (
    <main className="room-page">
      <nav>
        <Link to="/screens/login">
          <img className="pp-lockup" src="/wordmark.svg" alt="PingPong" />
        </Link>
        {state?.partySearch ? (
          <Link
            to={partyListPath(state.partySearch)}
            replace
            state={{ partySearch: state.partySearch }}
          >
            {t("파티 목록으로")}
          </Link>
        ) : (
          <Link
            to="/screens/code"
            state={{ origin: { from: "home", agent: false } }}
          >
            {t("다른 초대 코드 입력")}
          </Link>
        )}
      </nav>
      {pathname === "/rooms/current" ? (
        <RoomRecovery auto />
      ) : link !== null ? (
        <Invite key={link} code={link} />
      ) : pathname === "/rooms/join" && invite ? (
        <Invite key={invite.code} {...invite} />
      ) : (
        <>
          {needsConfirmation("join") && (
            <p role="status">{t(entryWarning.join)}</p>
          )}
          <Link
            to="/screens/code"
            state={{ origin: { from: "home", agent: false } }}
          >
            {t("입장 정보가 없어요. 초대 코드를 다시 입력해 주세요.")}
          </Link>
        </>
      )}
    </main>
  );
}
