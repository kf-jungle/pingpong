import { useDisplay } from "../../shared/display/language";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router";
import { useMember } from "../account/account";
import type { Member } from "../account/accountApi";
import { GoogleLogin } from "../account/GoogleLogin";
import { rememberReturnPath } from "../account/returnPath";
import { RoomDialog } from "../room/RoomDialog";
import { RulesConsent } from "./RulesConsent";
import {
  accountChanged,
  rulesChanged,
  serverPath,
  useServers,
} from "./serverApi";
import {
  inviteEnded,
  inviteError,
  joinServer,
  previewInvite,
  serverInvitePath,
} from "./serverInviteApi";
import { useServerJoin } from "./useServerJoin";
import "./serverInvites.css";

const title = "서버 초대";

/** 초대 링크로 연 화면. 로그인하지 않아도 어떤 서버인지 먼저 보여 준다. */
export function ServerJoinScreen({ code }: { code: string }) {
  const member = useMember();
  // 로그인이 풀리거나 다른 계정으로 바뀌면 앞 계정의 가입 결과를 지운다.
  return <Join key={member?.userId} code={code} member={member} />;
}

function Join({ code, member }: { code: string; member: Member | null }) {
  const { t } = useDisplay();
  const navigate = useNavigate();
  const server = useQuery({
    queryKey: ["server-invite", code],
    queryFn: ({ signal }) => previewInvite(code, signal),
    networkMode: "always",
    retry: false,
    gcTime: 0,
  });
  const join = useServerJoin(
    ({ userId, rules }: { userId: string; rules?: number }) =>
      joinServer(code, userId, rules),
  );
  // 동의한 규칙의 번호. 그사이 규칙이 바뀌면 번호가 달라져 다시 동의해야 한다.
  const [agreed, setAgreed] = useState<number>();
  // 이미 들어온 멤버에게는 규칙이 바뀌었어도 다시 묻지 않는다. 서버 목록을 받지 못하면 동의를 받는다.
  const mine = useServers();
  // 서버가 동의를 요구했으면 그사이 내보내진 것이다. 목록이 아직 그대로여도 동의를 받는다.
  const [asked, setAsked] = useState(false);
  const joined =
    !asked && mine.data?.some((it) => it.serverId === server.data?.serverId);
  const rules = joined ? null : server.data?.rules;
  const version = rules ? server.data?.rulesVersion : undefined;
  const checking = server.isPending || (!!rules && mine.isLoading);
  useEffect(() => {
    document.title = t(title) + " · PingPong";
  }, [t]);
  // 가입에 실패한 뒤 링크가 끝났으면 앞의 오류보다 만료를 알린다.
  const error = inviteEnded(server.error)
    ? server.error
    : (join.error ?? server.error);
  const ended = inviteEnded(error);
  const busy = join.isPending || join.isSuccess;
  const path = serverInvitePath(code);
  return (
    <RoomDialog
      title={t(title)}
      close={() => void navigate(member ? "/screens/home" : "/")}
    >
      <div className="server-join">
        {server.data && !ended && (
          <p>
            <b>{server.data.name}</b>
            {t("멤버")} {server.data.memberCount}
            {t("명")}
          </p>
        )}
        {checking && <p role="status">{t("초대를 확인하고 있어요.")}</p>}
        {error && (
          <p role="alert">
            {accountChanged(error)
              ? t(
                  "로그인한 계정이 바뀌었어요. 새로고침한 뒤 다시 들어가 주세요.",
                )
              : t(inviteError(error))}
          </p>
        )}
        {server.isError && !ended && (
          <button
            type="button"
            disabled={server.isFetching}
            onClick={() => void server.refetch()}
          >
            {t("다시 시도")}
          </button>
        )}
        {!checking && !ended && rules && (
          <RulesConsent
            rules={rules}
            agreed={agreed === version}
            disabled={busy}
            onChange={
              // 동의는 계정에 남기므로 로그인한 뒤에 받는다.
              member
                ? (checked) => {
                    join.reset();
                    setAgreed(checked ? version : undefined);
                  }
                : undefined
            }
          />
        )}
        {server.data &&
          !ended &&
          (member ? (
            <button
              type="button"
              className="cr-primary"
              disabled={busy || (version !== undefined && agreed !== version)}
              onClick={() =>
                join.mutate(
                  { userId: member.userId, rules: version },
                  {
                    // 바뀐 규칙을 받아 다시 보여 준다.
                    onError: (error) => {
                      if (!rulesChanged(error)) return;
                      setAsked(true);
                      void server.refetch();
                    },
                    // 기다리다 화면을 닫았으면 부르지 않는다. 보던 화면에 그대로 둔다.
                    onSuccess: ({ serverId }) =>
                      // 뒤로 가기로 이미 쓴 초대 화면에 돌아오지 않게 한다.
                      void navigate(serverPath(serverId), {
                        replace: true,
                        state: { openMenu: true },
                      }),
                  },
                )
              }
            >
              {busy ? t("들어가는 중…") : t("서버에 들어가기")}
            </button>
          ) : (
            <>
              <p>
                {t("로그인하면 이 화면으로 돌아와 서버에 들어갈 수 있어요.")}
              </p>
              <GoogleLogin returnTo={path}>
                {t("Google로 계속하기")}
              </GoogleLogin>
              <Link
                className="btn big blk"
                to="/screens/login"
                onClick={() => rememberReturnPath(path)}
              >
                {t("이메일로 계속하기")}
              </Link>
            </>
          ))}
      </div>
    </RoomDialog>
  );
}
