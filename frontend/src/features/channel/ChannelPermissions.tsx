import { useDisplay } from "../../shared/display/language";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router";
import { ApiError } from "../../shared/api/client";
import { useMember } from "../account/account";
import { ChannelPermissionEditor } from "./ChannelPermissionEditor";
import { loadPermissions, savePermissions } from "./channelPermissionApi";
import type { OpenServer, Channel } from "./serverApi";

export function ChannelPermissions({ server }: { server: OpenServer | null }) {
  const { t } = useDisplay();
  const member = useMember();
  if (!member)
    return (
      <Link className="web-empty" to="/screens/login">
        {t("로그인하면 채널 권한을 확인할 수 있습니다.")}
      </Link>
    );
  if (server?.pending)
    return <p role="status">{t("채널을 확인하고 있습니다.")}</p>;
  if (server?.failed && (!server.owner || !server.channel))
    return <ServerFailure retry={server.retry} />;
  if (server?.denied)
    return (
      <p className="web-empty" role="alert">
        {t("이 서버에 접근할 수 없습니다.")}
      </p>
    );
  if (!server?.channel)
    return (
      <p className="web-empty" role="alert">
        {t("서버에서 채널을 선택해 주세요.")}
      </p>
    );
  if (!server.owner)
    return (
      <p className="web-empty" role="alert">
        {t("서버 소유자만 채널 권한을 설정할 수 있습니다.")}
      </p>
    );
  return (
    <div className="pg-s web-content permission-panel">
      <Permissions
        key={JSON.stringify([
          member.userId,
          server.serverId,
          server.channel.channelId,
        ])}
        serverId={server.serverId}
        channel={server.channel}
        userId={member.userId}
        failed={server.failed}
        retry={server.retry}
      />
    </div>
  );
}

function ServerFailure({ retry }: { retry?: () => void }) {
  const { t } = useDisplay();
  return (
    <div className="web-empty" role="alert">
      {t("서버를 확인할 수 없습니다.")}
      <button type="button" className="btn" onClick={retry}>
        {t("다시 불러오기")}
      </button>
    </div>
  );
}

function Permissions({
  serverId,
  channel,
  userId,
  failed,
  retry,
}: {
  serverId: string;
  channel: Channel;
  userId: string;
  failed: boolean;
  retry?: () => void;
}) {
  const { t } = useDisplay();
  const { channelId } = channel;
  const client = useQueryClient();
  // 이 계정·서버·채널에서 확인한 뒤의 일시 장애만 허용한다. 새 편집기는 이전 캐시만으로 열지 않는다.
  const [confirmed, setConfirmed] = useState(!failed);
  if (!confirmed && !failed) setConfirmed(true);
  const [savedVersion, setSavedVersion] = useState<string>();
  const result = useQuery({
    queryKey: ["channel-permissions", userId, serverId, channelId],
    queryFn: ({ signal }) =>
      loadPermissions(serverId, channelId, userId, signal),
    enabled: confirmed,
    networkMode: "always",
    retry: false,
    gcTime: 0,
    // 편집 중 다른 창의 버전으로 교체하면 충돌 검사를 건너뛰게 된다.
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  function reload() {
    setSavedVersion(undefined);
    void result.refetch();
  }
  if (!confirmed) return <ServerFailure retry={retry} />;
  if (!result.isFetchedAfterMount || result.isFetching || result.isPending)
    return <p role="status">{t("권한을 불러오고 있습니다.")}</p>;
  if (result.isError)
    return (
      <div className="web-empty" role="alert">
        {t(permissionError(result.error))}
        <button type="button" className="btn" onClick={reload}>
          {t("다시 불러오기")}
        </button>
      </div>
    );
  const { settings, targets, version } = result.data;
  return (
    <>
      {failed && (
        <p role="status">
          {t("서버 정보를 갱신하지 못했습니다.")}{" "}
          <button className="btn qui" type="button" onClick={retry}>
            {t("서버 다시 확인")}
          </button>
        </p>
      )}
      <ChannelPermissionEditor
        key={result.dataUpdatedAt}
        initial={settings}
        targets={targets}
        owner
        type={channel.type}
        reload={reload}
        save={async (next, reset) => {
          const saved = await savePermissions(
            channelId,
            savedVersion ?? version,
            next,
            reset,
          );
          setSavedVersion(saved.version);
          // 권한을 잃은 사람은 통화에서 나가므로 왼쪽 명단도 바로 맞춘다.
          void client.invalidateQueries({ queryKey: ["servers"] });
        }}
      />
    </>
  );
}

function permissionError(error: unknown) {
  if (error instanceof ApiError) {
    if (error.status === 501)
      return "채널 권한 설정이 아직 활성화되지 않았습니다.";
    if (error.status === 403) return "이 채널의 권한을 변경할 수 없습니다.";
    if (error.code === "INVALID_RESPONSE")
      return "권한 또는 대상 목록을 확인할 수 없습니다.";
  }
  return "권한을 불러오지 못했습니다. 연결을 확인해 주세요.";
}
