import { useEffect } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router";
import { channelPath, type OpenServer } from "../channel/serverApi";
import { usePreferences } from "../settings/usePreferences";

export function serverPath(screen: string, serverId: string) {
  return (
    "/screens/" + screen + "?" + new URLSearchParams({ server_id: serverId })
  );
}

// 채널의 소속과 종류는 서버 상세에서, 내 쓰기 권한과 수신 설정은 알림 대상에서 확인한다.
export function useChatTarget(id: string, server: OpenServer | null) {
  const { query, member } = usePreferences();
  const [params] = useSearchParams();
  const location = useLocation();
  const requested = params.get("channel_id");
  const direct = id === "dm" && !!requested;
  const legacy = !server && (id === "channel-text" || id === "channel-notice");
  const active = server?.channel;
  const chat =
    legacy || active?.type === "text" || active?.type === "announcement";
  const targets =
    query.data?.userId === member?.userId ? query.data?.targets : undefined;
  const channelId = active?.channelId ?? requested;
  const channel = chat
    ? targets?.find(
        (t) =>
          t.channelId &&
          (channelId === null || t.channelId === channelId) &&
          (!server || t.serverId === server.serverId),
      )
    : undefined;
  // 기존 알림 링크에는 채널 ID만 있다. 서버를 알아낸 뒤 상세 조회로 접근과 채널 종류를 다시 확인한다.
  let redirect: string | undefined;
  if (legacy && channel?.channelId)
    redirect =
      serverPath("channel-text", channel.serverId) +
      "&channel_id=" +
      encodeURIComponent(channel.channelId);
  // 첫 채널도 주소에 남겨 알림 중복을 막는다. 같은 화면의 메뉴와 입력 상태는 유지한다.
  const path = server && active ? channelPath(server.serverId, active) : null;
  const navigate = useNavigate();
  useEffect(() => {
    if (path && path !== location.pathname + location.search)
      void navigate(path, { replace: true, state: location.state });
  }, [path, location, navigate]);
  return { query, channel, channelId, chat, direct, redirect };
}

export type Navigation = ReturnType<typeof useChatTarget>;
