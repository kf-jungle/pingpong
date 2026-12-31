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
    onSuccess: () => client.invalidateQueries({ queryKey: ["servers"] }),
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
