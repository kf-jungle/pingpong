import { useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router";
import { useMember } from "../account/account";
import type { Member } from "../account/accountApi";
import { GoogleLogin } from "../account/GoogleLogin";
import { rememberReturnPath } from "../account/returnPath";
import { RoomDialog } from "../room/RoomDialog";
import { serverPath } from "./serverApi";
import {
  inviteEnded,
  inviteError,
  joinServer,
  previewInvite,
  serverInvitePath,
} from "./serverInviteApi";
import "./serverInvites.css";

const title = "서버 초대";

/** 초대 링크로 연 화면. 로그인하지 않아도 어떤 서버인지 먼저 보여 준다. */
export function ServerJoinScreen({ code }: { code: string }) {
  const member = useMember();
  // 로그인이 풀리거나 다른 계정으로 바뀌면 앞 계정의 가입 결과를 지운다.
  return <Join key={member?.userId} code={code} member={member} />;
}

function Join({ code, member }: { code: string; member: Member | null }) {
  const navigate = useNavigate();
  const client = useQueryClient();
  const server = useQuery({
    queryKey: ["server-invite", code],
    queryFn: ({ signal }) => previewInvite(code, signal),
    networkMode: "always",
    retry: false,
    gcTime: 0,
  });
  const join = useMutation({
    mutationFn: () => joinServer(code),
    networkMode: "always",
    // 화면을 닫으면 초대 코드를 메모리에 남기지 않는다.
    gcTime: 0,
    // 채널을 볼 수 있는지는 알림 설정의 대상 목록으로 정한다. 새 목록을 받은 뒤 서버를 열어야 채널이 막혀 보이지 않는다.
    onSuccess: async () => {
      const settings = { queryKey: ["notification-settings"] };
      // 첫 조회가 아직 끝나지 않았으면 무효화해도 가입 전 목록을 그대로 쓴다.
      // 받은 목록이 있으면 무효화가 다시 받는다. 그때도 취소하면 알림 소켓이 옛 목록으로 대기 중인 알림을 처리한다.
      await client.cancelQueries({
        ...settings,
        predicate: (query) => query.state.data === undefined,
      });
      await Promise.all([
        client.invalidateQueries(settings),
        client.invalidateQueries({ queryKey: ["servers"] }),
      ]);
    },
  });
  useEffect(() => {
    document.title = title + " · PingPong";
  }, []);
  // 가입에 실패한 뒤 링크가 끝났으면 앞의 오류보다 만료를 알린다.
  const error = inviteEnded(server.error)
    ? server.error
    : (join.error ?? server.error);
  const ended = inviteEnded(error);
  const busy = join.isPending || join.isSuccess;
  const path = serverInvitePath(code);
  return (
    <RoomDialog
      title={title}
      close={() => void navigate(member ? "/screens/home" : "/")}
    >
      <div className="server-join">
        {server.data && !ended && (
          <p>
            <b>{server.data.name}</b>
            멤버 {server.data.memberCount}명
          </p>
        )}
        {server.isPending && <p role="status">초대를 확인하고 있어요.</p>}
        {error && <p role="alert">{inviteError(error)}</p>}
        {server.isError && !ended && (
          <button
            type="button"
            disabled={server.isFetching}
            onClick={() => void server.refetch()}
          >
            다시 시도
          </button>
        )}
        {server.data &&
          !ended &&
          (member ? (
            <button
              type="button"
              className="cr-primary"
              disabled={busy}
              onClick={() =>
                join.mutate(undefined, {
                  // 기다리다 화면을 닫았으면 부르지 않는다. 보던 화면에 그대로 둔다.
                  onSuccess: ({ serverId }) =>
                    // 뒤로 가기로 이미 쓴 초대 화면에 돌아오지 않게 한다.
                    void navigate(serverPath(serverId), {
                      replace: true,
                      state: { openMenu: true },
                    }),
                })
              }
            >
              {busy ? "들어가는 중…" : "서버에 들어가기"}
            </button>
          ) : (
            <>
              <p>로그인하면 이 화면으로 돌아와 서버에 들어갈 수 있어요.</p>
              <GoogleLogin returnTo={path}>Google로 계속하기</GoogleLogin>
              <Link
                className="btn big blk"
                to="/screens/login"
                onClick={() => rememberReturnPath(path)}
              >
                이메일로 계속하기
              </Link>
            </>
          ))}
      </div>
    </RoomDialog>
  );
}
