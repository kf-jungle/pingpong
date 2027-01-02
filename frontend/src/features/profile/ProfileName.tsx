import { useState } from "react";
import { ProfileCard } from "./ProfileCard";
import "./profile.css";

/** 누르면 프로필을 여는 이름. 서버 안에서는 serverId를 넣는다. */
export function ProfileName({
  userId,
  serverId,
  name,
  status,
}: {
  userId: string;
  serverId?: string;
  name: string;
  /** 접속 상태를 실시간으로 받는 목록에서만 넣는다. */
  status?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="profile-name"
        aria-haspopup="dialog"
        title="프로필 보기"
        onClick={() => setOpen(true)}
      >
        {name}
      </button>
      {open && (
        <ProfileCard
          userId={userId}
          serverId={serverId}
          status={status}
          close={() => setOpen(false)}
        />
      )}
    </>
  );
}
