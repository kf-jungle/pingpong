import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  ClipboardList,
  RotateCw,
  Shield,
  Users,
} from "lucide-react";
import { Link, Navigate } from "react-router";
import { ApiError } from "../../shared/api/client";
import {
  currentMember,
  noteLoginRequired,
  useMember,
} from "../account/account";
import { serverPath } from "../channel/serverApi";
import { memberPathId } from "./memberApi";
import { reasonLabels } from "./reportApi";
import { listReports } from "./reviewApi";
import { serverPath as settingsPath } from "../workspace/serverRooms";
import "./serverReports.css";

const displayDate = new Intl.DateTimeFormat("ko-KR", {
  dateStyle: "medium",
  timeStyle: "short",
});

export function ServerReports({ serverId }: { serverId: string }) {
  const viewer = useMember();
  const valid = memberPathId.safeParse(serverId).success;
  if (!viewer) return <Navigate replace to="/screens/login" />;
  return (
    <main className="cr-ui server-reports">
      <aside>
        <Link to="/screens/home">
          <img src="/wordmark.svg" alt="PingPong 홈" width="108" />
        </Link>
        {valid && (
          <>
            <Link to={serverPath(serverId)}>
              <ArrowLeft size={16} aria-hidden="true" />
              서버로 돌아가기
            </Link>
            <h2>서버 설정</h2>
            <nav aria-label="서버 설정">
              <Link to={settingsPath("members", serverId)}>
                <Users size={18} aria-hidden="true" />
                멤버 관리
              </Link>
              <Link to={settingsPath("roles", serverId)}>
                <Shield size={18} aria-hidden="true" />
                역할 관리
              </Link>
              <span aria-current="page">
                <ClipboardList size={18} aria-hidden="true" />
                신고 목록
              </span>
            </nav>
          </>
        )}
      </aside>
      <section>
        <h1>신고 목록</h1>
        {valid ? (
          <ReportPage
            key={JSON.stringify([viewer.userId, serverId])}
            serverId={serverId}
            viewerId={viewer.userId}
          />
        ) : (
          <p role="alert">서버를 먼저 선택해 주세요.</p>
        )}
      </section>
    </main>
  );
}

function ReportPage({
  serverId,
  viewerId,
}: {
  serverId: string;
  viewerId: string;
}) {
  const [before, setBefore] = useState<string>();
  const query = useQuery({
    queryKey: ["server-reports", viewerId, serverId, before],
    queryFn: async ({ signal }) => {
      try {
        return await listReports(serverId, before, signal);
      } catch (error) {
        if (!signal.aborted && currentMember()?.userId === viewerId)
          noteLoginRequired(error);
        throw error;
      }
    },
    retry: false,
    networkMode: "always",
    gcTime: 0,
    refetchOnMount: "always",
  });

  // 재입장과 재검사 중에는 이전 권한으로 조회한 목록을 보여 주지 않는다.
  if (query.isFetching || !query.isFetchedAfterMount)
    return <p role="status">신고 목록을 불러오는 중이에요.</p>;
  if (query.error || !query.data) {
    const code = query.error instanceof ApiError ? query.error.code : "";
    if (code === "LOGIN_REQUIRED")
      return <Navigate replace to="/screens/login" />;
    const invalid = code === "INVALID_REQUEST" && before;
    return (
      <>
        <p role="alert">
          {code === "FORBIDDEN"
            ? "이 서버의 신고 목록을 볼 권한이 없어요."
            : invalid
              ? "다음 페이지를 열 수 없어요. 처음부터 다시 확인해 주세요."
              : "신고 목록을 불러오지 못했어요."}
        </p>
        <button
          onClick={() =>
            invalid ? setBefore(undefined) : void query.refetch()
          }
        >
          {invalid ? "처음으로" : "다시 시도"}
        </button>
      </>
    );
  }
  const { items, nextBefore } = query.data;
  return (
    <>
      <div className="cr-actions">
        <h2>접수된 신고</h2>
        <button onClick={() => void query.refetch()}>
          <RotateCw size={16} aria-hidden="true" />
          새로고침
        </button>
      </div>
      <p>이 서버의 계정·메시지 신고를 최신순으로 표시해요.</p>
      {!items.length ? (
        <p role="status">
          {before ? "더 이상 신고가 없어요." : "접수된 신고가 없어요."}
        </p>
      ) : (
        <ol aria-label="신고 내역">
          {items.map((item) => (
            <li key={item.reportId}>
              <div>
                <strong>
                  {item.targetType === "USER" ? "계정" : "메시지"}
                </strong>
                <time dateTime={item.createdAt}>
                  {displayDate.format(new Date(item.createdAt))}
                </time>
              </div>
              <p>
                {item.reasonCodes.map((code) => reasonLabels[code]).join(" · ")}
              </p>
              <small>신고 번호 {item.reportId}</small>
            </li>
          ))}
        </ol>
      )}
      <nav className="cr-actions" aria-label="신고 목록 페이지">
        {before && (
          <button onClick={() => setBefore(undefined)}>처음으로</button>
        )}
        {nextBefore && (
          <button onClick={() => setBefore(nextBefore)}>다음 페이지</button>
        )}
      </nav>
    </>
  );
}
