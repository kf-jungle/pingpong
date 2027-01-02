import { useEffect, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { RequiredField } from "../room/formFields";
import { entryOutcomeUnknown } from "../room/roomApi";
import { RoomDialog } from "../room/RoomDialog";
import {
  deleteChannel,
  serverError,
  serverPath,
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
  const client = useQueryClient();
  const navigate = useNavigate();
  const [typed, setTyped] = useState("");
  // 지우는 동안 다른 화면으로 갔으면 그대로 둔다.
  const shown = useRef(false);
  useEffect(() => {
    shown.current = true;
    return () => {
      shown.current = false;
    };
  }, []);
  const remove = useMutation({
    mutationFn: () => deleteChannel(channel.channelId),
    networkMode: "always",
    onSuccess: () => {
      if (!shown.current) return;
      if (current) void navigate(serverPath(serverId), { replace: true });
      close();
    },
    // 지워진 뒤 응답만 끊겼을 수 있어 결과와 상관없이 목록을 다시 받는다.
    onSettled: () => {
      void client.invalidateQueries({ queryKey: ["servers"] });
      void client.invalidateQueries({ queryKey: ["notification-settings"] });
    },
  });
  const calling = channel.type === "voice" ? (channel.participants ?? 0) : 0;
  const ready = same(typed, channel.name);
  return (
    <RoomDialog title={`'${channel.name}' 채널을 지울까요?`} close={close}>
      <div className="room-page room-create">
        <form
          className="room-card channel-delete"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            if (ready && !remove.isPending) remove.mutate();
          }}
        >
          <p>
            {channel.type === "voice"
              ? "지운 채널은 되돌릴 수 없어요."
              : "이 채널의 글이 모두 지워지고 되돌릴 수 없어요."}
          </p>
          {calling > 0 && (
            <p>
              <strong>지금 {calling}명이 통화 중이에요.</strong> 지우면 통화가
              바로 끊겨요.
            </p>
          )}
          <fieldset className="room-fields" disabled={remove.isPending}>
            <RequiredField
              label="확인을 위해 채널 이름을 써 주세요"
              placeholder={channel.name}
              autoComplete="off"
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
            />
          </fieldset>
          {remove.isError && (
            <p role="alert">
              {entryOutcomeUnknown(remove.error)
                ? "지워졌는지 확인하지 못했어요. 창을 닫고 목록을 확인해 주세요."
                : serverError(remove.error)}
            </p>
          )}
          <div className="room-actions">
            <button type="button" onClick={close}>
              취소
            </button>
            <button type="submit" disabled={!ready || remove.isPending}>
              {remove.isPending ? "지우는 중…" : "채널 삭제"}
            </button>
          </div>
        </form>
      </div>
    </RoomDialog>
  );
}
