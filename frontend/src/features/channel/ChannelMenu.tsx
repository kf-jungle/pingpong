import { useDisplay } from "../../shared/display/language";
import { useEffect, useId, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Ellipsis, Pencil, ShieldCheck, Trash2 } from "lucide-react";
import { Link } from "react-router";
import { ChannelDeleteDialog } from "./ChannelDeleteDialog";
import { NameDialog } from "./NameDialog";
import {
  channelPermissionsPath,
  renameChannel,
  type Channel,
} from "./serverApi";
import { useMenu } from "./useMenu";

/** 채널 줄 끝의 ⋯ 메뉴. 채널을 관리할 수 있는 사람에게만 보인다. */
export function ChannelMenu({
  serverId,
  channel,
  current,
  owner,
  onSelect,
}: {
  serverId: string;
  channel: Channel;
  current: boolean;
  owner: boolean;
  onSelect: () => void;
}) {
  const { t } = useDisplay();
  const id = useId();
  const client = useQueryClient();
  const { button, menu, open, setOpen } = useMenu();
  const [dialog, setDialog] = useState<"rename" | "delete" | null>(null);
  // 맨 아래 채널의 메뉴는 목록 밖으로 나가 가려진다.
  useEffect(() => {
    if (open) menu.current?.scrollIntoView?.({ block: "nearest" });
  }, [open, menu]);
  function show(next: "rename" | "delete") {
    setOpen(false);
    // 창은 닫힐 때 열기 전의 초점으로 돌아간다. 메뉴 항목은 사라지므로 여는 버튼에 두고 연다.
    button.current?.focus();
    setDialog(next);
  }
  const close = () => setDialog(null);
  async function rename(name: string) {
    await renameChannel(channel.channelId, { name });
    void client.invalidateQueries({ queryKey: ["notification-settings"] });
    await client.invalidateQueries({ queryKey: ["servers"] });
    return close;
  }
  return (
    <>
      <button
        type="button"
        className="ib"
        ref={button}
        title={t("채널 메뉴")}
        aria-label={t("{0} 채널 메뉴", channel.name)}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen(!open)}
      >
        <Ellipsis size={16} aria-hidden="true" />
      </button>
      {open && (
        <nav
          className="sy-menu server-menu channel-menu"
          id={id}
          ref={menu}
          aria-label={t("{0} 채널 메뉴", channel.name)}
        >
          <button
            type="button"
            className="sy-item"
            aria-haspopup="dialog"
            onClick={() => show("rename")}
          >
            <Pencil className="ic" aria-hidden="true" />
            {t("이름 바꾸기")}
          </button>
          {owner && (
            <Link
              className="sy-item"
              to={channelPermissionsPath(serverId, channel.channelId)}
              onClick={() => {
                setOpen(false);
                onSelect();
              }}
            >
              <ShieldCheck className="ic" aria-hidden="true" />
              {t("권한 설정")}
            </Link>
          )}
          <button
            type="button"
            className="sy-item channel-remove"
            aria-haspopup="dialog"
            onClick={() => show("delete")}
          >
            <Trash2 className="ic" aria-hidden="true" />
            {t("채널 삭제")}
          </button>
        </nav>
      )}
      {dialog === "rename" && (
        <NameDialog
          title="채널 이름 바꾸기"
          label="채널 이름"
          initial={channel.name}
          submitText="저장"
          busyText="저장하는 중…"
          unknownText="바뀌었는지 확인하지 못했어요. 창을 닫고 목록을 확인해 주세요."
          close={close}
          submit={rename}
        />
      )}
      {dialog === "delete" && (
        <ChannelDeleteDialog
          serverId={serverId}
          channel={channel}
          current={current}
          close={close}
        />
      )}
    </>
  );
}
