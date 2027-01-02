import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Megaphone } from "lucide-react";
import { RoomDialog } from "../room/RoomDialog";
import {
  games,
  roomError,
  roomNameLimit,
  type RoomSession,
} from "../room/roomApi";
import { changeRecruitment } from "../room/roomSession";
import { DialogSelect } from "./DialogSelect";
import type { Room } from "../room/useRoom";

export function RecruitAction({
  session,
  room,
}: {
  session: RoomSession;
  room: Room;
}) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [game, setGame] = useState("");
  const cache = useQueryClient();
  const change = useMutation({
    mutationFn: (name: string) =>
      changeRecruitment(session, name, name ? game || undefined : undefined),
    networkMode: "always",
    retry: false,
    onSuccess: () => {
      setOpen(false);
      setTitle("");
    },
    onSettled: () => cache.invalidateQueries({ queryKey: ["servers"] }),
  });
  const listed = !!room.voiceChannel?.recruitmentTitle;
  const close = () => {
    if (!change.isPending) {
      setOpen(false);
      change.reset();
    }
  };
  return (
    <>
      <button
        type="button"
        className={listed ? "recruit-stop" : "recruit-create"}
        disabled={change.isPending}
        onClick={() => (listed ? change.mutate("") : setOpen(true))}
      >
        {!listed && <Megaphone size={16} />}
        {listed ? "모집 마감" : "모집 시작"}
      </button>
      {change.isError && !open && (
        <span role="alert">{roomError(change.error)}</span>
      )}
      {open && !listed && (
        <RoomDialog title="파티 모집 시작" close={close}>
          <form
            className="voice-recruit-form"
            onSubmit={(event) => {
              event.preventDefault();
              if (title.trim() && !change.isPending)
                change.mutate(title.trim());
            }}
          >
            <p>
              {room.name} · {room.participants.length}명
            </p>
            <label>
              모집 제목
              <input
                required
                maxLength={roomNameLimit}
                placeholder="어떤 플레이를 함께할까요?"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </label>
            <DialogSelect
              label="게임 (선택)"
              value={game}
              onChange={setGame}
              options={[
                { value: "", text: "지정 안 함" },
                ...Object.entries(games).map(([value, text]) => ({
                  value,
                  text,
                })),
              ]}
            />
            <small>
              이 서버의 멤버가 모집 목록에서 바로 이 음성방에 입장할 수 있어요.
            </small>
            {change.isError && <p role="alert">{roomError(change.error)}</p>}
            <footer className="cr-actions">
              <button type="button" disabled={change.isPending} onClick={close}>
                취소
              </button>
              <button
                type="submit"
                className="cr-primary"
                disabled={!title.trim() || change.isPending}
              >
                {change.isPending ? "등록 중…" : "모집 시작"}
              </button>
            </footer>
          </form>
        </RoomDialog>
      )}
    </>
  );
}
