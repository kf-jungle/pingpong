import { channelIcons } from "./channelIcons";
import type { ChannelType, OpenChannel } from "./serverApi";

const kinds: Record<ChannelType, string> = {
  text: "글 채널은",
  voice: "음성 채널은",
  announcement: "공지 채널은",
};

/** 글, 음성, 공지는 아직 연결하지 않았다. 쓸 수 있는 것처럼 보이는 입력창을 두지 않는다. */
export function ChannelPanel({ pending, channel }: OpenChannel) {
  const Icon = channel ? channelIcons[channel.type] : null;
  return (
    <div className="pg-s web-content">
      <div className="web-empty" role="status">
        {Icon && <Icon size={32} aria-hidden="true" />}
        {channel
          ? `${kinds[channel.type]} 아직 준비 중이에요.`
          : pending
            ? "채널을 불러오는 중…"
            : "채널을 찾을 수 없어요."}
      </div>
    </div>
  );
}
