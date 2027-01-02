import { useQuery } from "@tanstack/react-query";
import { ApiError } from "../../shared/api/client";
import { useMember } from "../account/account";
import { PresenceLabel } from "../presence/PresenceLabel";
import { RoomAvatar } from "../room/RoomAvatar";
import { RoomDialog } from "../room/RoomDialog";
import { getProfile, serverProfileError } from "./profileApi";

export function ProfileCard({
  userId,
  serverId,
  status,
  close,
}: {
  userId: string;
  serverId?: string;
  status?: string;
  close: () => void;
}) {
  const viewer = useMember()?.userId;
  const { data, error, isFetching, refetch } = useQuery({
    queryKey: ["profile", viewer, userId, serverId],
    queryFn: ({ signal }) => getProfile(userId, serverId, signal),
    networkMode: "always",
    retry: false,
    gcTime: 0,
  });
  return (
    <RoomDialog title="프로필" close={close}>
      {error instanceof ApiError && error.code === "USER_NOT_FOUND" ? (
        <p role="alert">볼 수 없는 프로필이에요.</p>
      ) : error ? (
        <>
          <p role="alert">
            {serverProfileError(
              error,
              "프로필을 불러오지 못했어요. 연결을 확인해 주세요.",
            )}
          </p>
          <footer className="cr-actions">
            <button
              type="button"
              disabled={isFetching}
              onClick={() => void refetch()}
            >
              다시 시도
            </button>
          </footer>
        </>
      ) : data ? (
        <div className="profile-card">
          <RoomAvatar nickname={data.nickname} />
          <div>
            <strong>{data.nickname}</strong>{" "}
            <small>
              {data.accountNickname}#{data.tag}
            </small>
            <PresenceLabel status={status} />
          </div>
          {data.statusMessage && <p>{data.statusMessage}</p>}
          {data.bio && (
            <section>
              <h3>자기소개</h3>
              <p className="profile-bio">{data.bio}</p>
            </section>
          )}
        </div>
      ) : (
        <p role="status">프로필을 불러오는 중이에요.</p>
      )}
    </RoomDialog>
  );
}
