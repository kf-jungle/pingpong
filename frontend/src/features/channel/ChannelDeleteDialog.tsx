import { useDisplay } from "../../shared/display/language";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { NameDialog } from "./NameDialog";
import {
  deleteChannel,
  serverPath,
  useForgetChannel,
  type Channel,
} from "./serverApi";

// 맥에서 만든 이름은 자모가 풀려 있어 같은 글자도 다르게 저장될 수 있다.
const same = (a: string, b: string) =>
  a.trim().normalize() === b.trim().normalize();

/** 글은 되살릴 수 없어서 채널 이름을 직접 써야 지울 수 있다. */
export function ChannelDeleteDialog({
  serverId,
  channel,
  current,
  close,
}: {
  serverId: string;
  channel: Channel;
  current: boolean;
  close: () => void;
}) {
  const { t } = useDisplay();
  const client = useQueryClient();
  const navigate = useNavigate();
  const forget = useForgetChannel(serverId);
  async function remove() {
    await deleteChannel(channel.channelId);
    void client.invalidateQueries({ queryKey: ["servers"] });
    void client.invalidateQueries({ queryKey: ["notification-settings"] });
    return () => {
      forget(channel.channelId);
      if (current) void navigate(serverPath(serverId), { replace: true });
      close();
    };
  }
  const calling = channel.type === "voice" ? (channel.participants ?? 0) : 0;
  return (
    <NameDialog
      title={t("'{0}' 채널을 지울까요?", channel.name)}
      label="확인을 위해 채널 이름을 써 주세요"
      submitText="채널 삭제"
      busyText="지우는 중…"
      unknownText="지워졌는지 확인하지 못했어요. 창을 닫고 목록을 확인해 주세요."
      accept={(name) => same(name, channel.name)}
      close={close}
      submit={remove}
      before={
        <>
          <p>
            {t(
              channel.type === "voice"
                ? "지운 채널은 되돌릴 수 없어요."
                : "이 채널의 글이 모두 지워지고 되돌릴 수 없어요.",
            )}
          </p>
          {calling > 0 && (
            <p>
              <strong>{t("지금 {0}명이 통화 중이에요.", calling)}</strong>{" "}
              {t("지우면 통화가 바로 끊겨요.")}
            </p>
          )}
        </>
      }
    />
  );
}
