import { useState } from "react";
import { useNavigate } from "react-router";
import { useMutation } from "@tanstack/react-query";
import { LogOut } from "lucide-react";
import { RoomDialog } from "../room/RoomDialog";
import { useSession } from "../room/session";
import { logout } from "./logout";

export function LogoutButton({ icon = false }: { icon?: boolean }) {
  const navigate = useNavigate();
  const inRoom = useSession((s) => !!s.current);
  const [open, setOpen] = useState(false);
  const request = useMutation({
    mutationFn: async () => {
      await logout();
      await navigate("/screens/login", { replace: true });
    },
    networkMode: "always",
    onError: () => setOpen(true),
  });
  return (
    <>
      <button
        type="button"
        className={icon ? "sy-icon" : "btn"}
        aria-label={icon ? "로그아웃" : undefined}
        disabled={request.isPending}
        onClick={() => {
          if (!inRoom) return request.mutate();
          request.reset();
          setOpen(true);
        }}
      >
        {icon ? <LogOut size={20} aria-hidden="true" /> : "로그아웃"}
      </button>
      {open && (
        <RoomDialog title="로그아웃할까요?" close={() => setOpen(false)}>
          {inRoom && <p>참여 중인 방에서도 나가요.</p>}
          {request.isError && (
            <p role="alert">
              로그아웃하지 못했어요. 연결을 확인하고 다시 시도해 주세요.
            </p>
          )}
          <footer className="cr-actions">
            <button type="button" onClick={() => setOpen(false)}>
              취소
            </button>
            <button
              type="button"
              className="cr-destructive"
              disabled={request.isPending}
              onClick={() => request.mutate()}
            >
              {request.isPending
                ? "로그아웃하는 중…"
                : request.isError
                  ? "다시 시도"
                  : "로그아웃"}
            </button>
          </footer>
        </RoomDialog>
      )}
    </>
  );
}
