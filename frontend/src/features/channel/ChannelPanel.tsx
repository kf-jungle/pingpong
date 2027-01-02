import { useDisplay } from "../../shared/display/language";
import { Link } from "react-router";
import { VoiceChannel } from "./VoiceChannel";
import { channelIcons } from "./channelIcons";
import type { ChannelType, OpenServer } from "./serverApi";

const kinds: Record<ChannelType, string> = {
  text: "글 채널은",
  voice: "음성 채널은",
  announcement: "공지 채널은",
};

function status({
  pending,
  failed,
  empty,
  canCreateChannel,
  channel,
}: OpenServer) {
  if (channel) return `${kinds[channel.type]} 아직 준비 중이에요.`;
  if (pending) return "채널을 불러오는 중…";
  if (failed) return "채널을 불러오지 못했어요. 잠시 후 다시 열어 주세요.";
  if (empty)
    return canCreateChannel
      ? "채널 옆의 +를 눌러 첫 채널을 만들어 보세요."
      : "아직 채널이 없어요.";
  return "채널을 찾을 수 없어요.";
}

export function ChannelPanel(props: OpenServer) {
  const { t } = useDisplay();
  if (!props.guest && props.channels && props.channel?.type === "voice")
    return (
      <VoiceChannel
        key={props.channel.channelId}
        channel={props.channel}
        serverId={props.serverId}
      />
    );
  const Icon = props.channel && channelIcons[props.channel.type];
  return (
    <div className="pg-s web-content">
      <div className="web-empty" role="status">
        {Icon && <Icon size={32} aria-hidden="true" />}
        {props.guest ? (
          <Link to="/screens/login">
            {t("로그인하면 채널을 볼 수 있어요.")}
          </Link>
        ) : (
          status(props)
        )}
      </div>
    </div>
  );
}
